<?php

namespace App\Services;

use App\Models\Admission;
use App\Models\AdmissionBed;
use App\Models\AdmissionCharge;
use App\Models\AuditLog;
use App\Models\Bed;
use App\Models\LedgerEntry;
use App\Models\PanelLedger;
use App\Models\Patient;
use App\Support\DocNumber;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Indoor patients. Every charge goes to the patient ledger (module "ipd") as it is added; bed rent is
 * worked out from the bed stays (days × rate) and posted at discharge. Deposits are ledger payments.
 */
class IpdService
{
    public const CHARGE_CATEGORIES = [
        'admission' => 'Admission fee', 'doctor_visit' => 'Doctor visit', 'procedure' => 'Procedure', 'operation' => 'Operation / OT',
        'nursing' => 'Nursing care', 'medicine' => 'Medicines & supplies', 'lab' => 'Lab / radiology', 'oxygen' => 'Oxygen / ventilator',
        'other' => 'Other',
    ];

    public function admit(array $data, int $userId): Admission
    {
        $patient = Patient::findOrFail($data['patient_id']);
        if (Admission::where('patient_id', $patient->id)->where('status', 'admitted')->exists()) {
            throw ValidationException::withMessages(['patient_id' => "{$patient->name} is already admitted."]);
        }
        $deposit = round((float) ($data['deposit'] ?? 0), 2);
        $method = $data['payment_method'] ?? 'cash';
        if ($deposit > 0 && $method !== 'cash' && empty($data['reference_no'])) {
            throw ValidationException::withMessages(['reference_no' => 'Reference / transaction # is required for non-cash payments.']);
        }

        return DocNumber::retry(fn () => DB::transaction(function () use ($data, $patient, $deposit, $method, $userId) {
            $bed = Bed::lockForUpdate()->findOrFail($data['bed_id']);
            if ($bed->status !== 'available') {
                throw ValidationException::withMessages(['bed_id' => "Bed {$bed->bed_no} is not available."]);
            }
            $at = Carbon::parse($data['admitted_at'] ?? now());

            $adm = Admission::create([
                'admission_no' => DocNumber::next(Admission::class, 'admission_no', 'ADM', 4),
                'patient_id' => $patient->id,
                'doctor_id' => $data['doctor_id'] ?? null,
                'referred_by_id' => $data['referred_by_id'] ?? null,
                'bed_id' => $bed->id,
                'admitted_at' => $at,
                'status' => 'admitted',
                'reason' => $data['reason'] ?? null,
                'provisional_diagnosis' => $data['provisional_diagnosis'] ?? null,
                'attendant_name' => $data['attendant_name'] ?? null,
                'attendant_relation' => $data['attendant_relation'] ?? null,
                'attendant_phone' => $data['attendant_phone'] ?? null,
                'created_by' => $userId,
            ]);
            AdmissionBed::create(['admission_id' => $adm->id, 'bed_id' => $bed->id, 'from_at' => $at, 'rate' => $bed->daily_rate]);
            $bed->update(['status' => 'occupied']);

            if (($fee = (float) ($data['admission_fee'] ?? 0)) > 0) {
                $this->addCharge($adm, ['category' => 'admission', 'description' => 'Admission fee', 'qty' => 1, 'rate' => $fee], $userId);
            }
            if ($deposit > 0) {
                $this->ledger($adm, 'payment', 'Advance deposit', credit: $deposit, userId: $userId, method: $method, reference: $data['reference_no'] ?? null);
            }
            AuditLog::record('admission.created', $adm, ['bed' => $bed->bed_no, 'deposit' => $deposit]);

            return $adm;
        }));
    }

    public function addCharge(Admission $adm, array $data, int $userId): AdmissionCharge
    {
        abort_if($adm->status !== 'admitted', 422, 'Patient is not admitted any more.');
        $qty = (float) ($data['qty'] ?? 1);
        $amount = round($qty * (float) $data['rate'], 2);
        abort_if($amount <= 0, 422, 'Amount must be more than zero.');

        return DB::transaction(function () use ($adm, $data, $qty, $amount, $userId) {
            $label = self::CHARGE_CATEGORIES[$data['category']] ?? ucfirst($data['category']);
            $desc = trim($data['description'] ?? '') ?: $label;
            $entry = $this->ledger($adm, 'charge', "IPD {$adm->admission_no}: {$desc}", debit: $amount, userId: $userId,
                date: $data['charge_date'] ?? null);

            return AdmissionCharge::create([
                'admission_id' => $adm->id,
                'charge_date' => $data['charge_date'] ?? today()->toDateString(),
                'category' => $data['category'],
                'description' => $desc,
                'qty' => $qty,
                'rate' => $data['rate'],
                'amount' => $amount,
                'ledger_entry_id' => $entry->id,
                'created_by' => $userId,
            ]);
        });
    }

    public function removeCharge(Admission $adm, AdmissionCharge $charge): void
    {
        abort_if($adm->status !== 'admitted' || $charge->admission_id !== $adm->id, 422, 'Charge cannot be removed after discharge.');
        DB::transaction(function () use ($charge) {
            LedgerEntry::whereKey($charge->ledger_entry_id)->delete();
            AuditLog::record('admission.charge_removed', $charge->admission, ['description' => $charge->description, 'amount' => $charge->amount]);
            $charge->delete();
        });
    }

    public function receivePayment(Admission $adm, float $amount, string $method, ?string $reference, int $userId, string $note = 'Deposit'): LedgerEntry
    {
        abort_if($adm->status === 'cancelled', 422, 'Admission is cancelled.');
        abort_if($amount <= 0, 422, 'Amount must be more than zero.');
        abort_if($method !== 'cash' && ! $reference, 422, 'Reference / transaction # is required for non-cash payments.');
        if ($adm->status === 'discharged') {
            $due = $this->bill($adm)['balance'];
            abort_if($amount > $due + 0.009, 422, "Amount is more than the balance (Rs {$due}).");
        }
        $entry = $this->ledger($adm, 'payment', $adm->status === 'discharged' ? 'Balance received' : $note, credit: $amount, userId: $userId, method: $method, reference: $reference);
        AuditLog::record('admission.payment', $adm, ['amount' => $amount]);

        return $entry;
    }

    public function transfer(Admission $adm, int $bedId, int $userId): Admission
    {
        abort_if($adm->status !== 'admitted', 422, 'Patient is not admitted.');
        abort_if($adm->bed_id === $bedId, 422, 'Patient is already on this bed.');

        return DB::transaction(function () use ($adm, $bedId) {
            $bed = Bed::lockForUpdate()->findOrFail($bedId);
            if ($bed->status !== 'available') {
                throw ValidationException::withMessages(['bed_id' => "Bed {$bed->bed_no} is not available."]);
            }
            $now = now();
            $adm->beds()->whereNull('to_at')->update(['to_at' => $now]);
            Bed::whereKey($adm->bed_id)->update(['status' => 'available']);
            AdmissionBed::create(['admission_id' => $adm->id, 'bed_id' => $bed->id, 'from_at' => $now, 'rate' => $bed->daily_rate]);
            $bed->update(['status' => 'occupied']);
            $from = $adm->bed?->bed_no;
            $adm->update(['bed_id' => $bed->id]);
            AuditLog::record('admission.transfer', $adm, ['from' => $from, 'to' => $bed->bed_no]);

            return $adm;
        });
    }

    /**
     * Running / final bill. Before discharge the bed rent is accrued from the stays;
     * after discharge it is part of the posted charges.
     */
    public function bill(Admission $adm): array
    {
        $adm->loadMissing('beds.bed.ward', 'charges');
        $end = $adm->discharged_at ?? now();
        // a transfer on the same day: the first bed of the day is charged, the next stay starts the next day
        $stays = $adm->beds->map(function ($s) use ($end) {
            $to = $s->to_at ?? $end;
            $days = Admission::stayDays($s->from_at, $to);

            return ['bed' => $s->bed?->bed_no, 'ward' => $s->bed?->ward?->name, 'from' => $s->from_at->format('Y-m-d H:i'),
                'to' => $s->to_at?->format('Y-m-d H:i'), 'days' => $days, 'rate' => (float) $s->rate, 'amount' => round($days * (float) $s->rate, 2)];
        });
        // stays shorter than a day after a transfer should not double-charge the day: charge total days of the admission
        $totalDays = Admission::stayDays($adm->admitted_at, $end);
        $stays = $this->fitDays($stays, $totalDays);

        $posted = round((float) $adm->charges->sum('amount'), 2);
        $accruedBed = $adm->status === 'admitted' ? round((float) $stays->sum('amount'), 2) : 0.0;
        $ledger = LedgerEntry::where('source_type', Admission::class)->where('source_id', $adm->id)->get();
        $paid = round((float) $ledger->where('entry_type', 'payment')->sum('credit'), 2);
        $refunded = round((float) $ledger->where('entry_type', 'refund')->sum('debit'), 2);
        $panel = PanelLedger::where('source_type', Admission::class)->where('source_id', $adm->id)->get();
        $panelBilled = round((float) $panel->sum('debit') - (float) $panel->sum('credit'), 2);
        $total = round($posted + $accruedBed, 2);
        $net = round($total - (float) $adm->discount, 2);

        return [
            'days' => $totalDays,
            'stays' => $stays->values(),
            'by_category' => $adm->charges->groupBy('category')->map(fn ($g) => round((float) $g->sum('amount'), 2)),
            'charges_total' => $posted,
            'bed_accrued' => $accruedBed,
            'total' => $total,
            'discount' => (float) $adm->discount,
            'net' => $net,
            'paid' => $paid,
            'refunded' => $refunded,
            'panel_billed' => $panelBilled,
            'balance' => round($net - $paid + $refunded - $panelBilled, 2),
        ];
    }

    /** Make the bed days of all stays add up to the admission's total days (transfer days are not counted twice). */
    protected function fitDays($stays, int $totalDays)
    {
        $sum = $stays->sum('days');
        if ($sum <= $totalDays || $stays->count() < 2) {
            return $stays;
        }
        $extra = $sum - $totalDays;

        return $stays->map(function ($s) use (&$extra) {
            if ($extra > 0 && $s['days'] > 1) {
                $cut = min($extra, $s['days'] - 1);
                $s['days'] -= $cut;
                $extra -= $cut;
                $s['amount'] = round($s['days'] * $s['rate'], 2);
            }

            return $s;
        });
    }

    /**
     * data: discharged_at?, discharge_type, final_diagnosis?, treatment?, investigations?, condition?, discharge_medicines?,
     *       discharge_advice?, follow_up_date?, discount?, bill_to_panel?, refund_method?
     */
    public function discharge(Admission $adm, array $data, int $userId): Admission
    {
        abort_if($adm->status !== 'admitted', 422, 'Patient is not admitted.');
        $panel = ! empty($data['bill_to_panel']) ? app(PanelService::class)->panelFor($adm->patient) : null;

        return DB::transaction(function () use ($adm, $data, $panel, $userId) {
            $at = Carbon::parse($data['discharged_at'] ?? now());
            abort_if($at->lt($adm->admitted_at), 422, 'Discharge time is before admission time.');
            $adm->beds()->whereNull('to_at')->update(['to_at' => $at]);
            $adm->discharged_at = $at;
            $adm->unsetRelation('beds');

            // post bed rent
            foreach ($this->bill($adm)['stays'] as $s) {
                if ($s['amount'] > 0) {
                    $entry = $this->ledger($adm, 'charge', "IPD {$adm->admission_no}: Bed {$s['bed']} ({$s['ward']}) {$s['days']} day(s)", debit: $s['amount'], userId: $userId);
                    AdmissionCharge::create([
                        'admission_id' => $adm->id, 'charge_date' => $at->toDateString(), 'category' => 'bed',
                        'description' => "Bed {$s['bed']} — {$s['ward']} ({$s['days']} × ".number_format($s['rate']).')',
                        'qty' => $s['days'], 'rate' => $s['rate'], 'amount' => $s['amount'], 'ledger_entry_id' => $entry->id, 'created_by' => $userId,
                    ]);
                }
            }
            $adm->unsetRelation('charges');

            $posted = (float) $adm->charges()->sum('amount');
            $discount = $panel && empty($data['discount'])
                ? round($posted * (float) $panel->discount_percent / 100, 2)
                : round(min((float) ($data['discount'] ?? 0), $posted), 2);
            if ($discount > 0) {
                $this->ledger($adm, 'discount', "IPD {$adm->admission_no} discount", credit: $discount, userId: $userId);
            }

            $adm->fill(collect($data)->only(['discharge_type', 'final_diagnosis', 'treatment', 'investigations', 'condition',
                'discharge_medicines', 'discharge_advice', 'follow_up_date'])->all());
            $adm->fill(['status' => 'discharged', 'discount' => $discount, 'discharged_by' => $userId, 'panel_id' => $panel?->id]);
            $adm->save();
            Bed::whereKey($adm->bed_id)->update(['status' => 'available']);

            $balance = $this->bill($adm->refresh())['balance'];
            if ($panel && $balance > 0) {
                app(PanelService::class)->bill($panel, $adm->patient, $adm, 'ipd', $balance, "IPD {$adm->admission_no} ({$adm->admitted_at->toDateString()} to {$at->toDateString()})", $userId);
            } elseif ($balance < 0) {
                // deposit was more than the bill: give the rest back
                $this->ledger($adm, 'refund', 'Deposit refunded at discharge', debit: -$balance, userId: $userId, method: $data['refund_method'] ?? 'cash');
            }
            AuditLog::record('admission.discharged', $adm, ['type' => $adm->discharge_type, 'discount' => $discount, 'panel' => $panel?->name]);

            return $adm;
        });
    }

    /** Admitted by mistake: only while nothing but deposits is on it; deposits are refunded. */
    public function cancel(Admission $adm, int $userId, ?string $reason): Admission
    {
        abort_if($adm->status !== 'admitted', 422, 'Only an active admission can be cancelled.');
        abort_if($adm->charges()->exists(), 422, 'Remove the charges first, or discharge the patient.');

        return DB::transaction(function () use ($adm, $userId, $reason) {
            $bill = $this->bill($adm);
            if ($bill['paid'] - $bill['refunded'] > 0) {
                $this->ledger($adm, 'refund', 'Deposit refunded (admission cancelled)', debit: $bill['paid'] - $bill['refunded'], userId: $userId, method: 'cash');
            }
            $adm->beds()->whereNull('to_at')->update(['to_at' => now()]);
            Bed::whereKey($adm->bed_id)->update(['status' => 'available']);
            $adm->update(['status' => 'cancelled', 'discharged_at' => now()]);
            AuditLog::record('admission.cancelled', $adm, ['reason' => $reason]);

            return $adm;
        });
    }

    public function ledger(Admission $adm, string $type, string $description, float $debit = 0, float $credit = 0,
        ?int $userId = null, ?string $method = null, ?string $reference = null, ?string $date = null): LedgerEntry
    {
        return LedgerEntry::create([
            'patient_id' => $adm->patient_id,
            'entry_date' => $date ?? today()->toDateString(),
            'entry_type' => $type,
            'module' => 'ipd',
            'source_type' => Admission::class,
            'source_id' => $adm->id,
            'description' => $description,
            'debit' => $debit,
            'credit' => $credit,
            'payment_method' => $method,
            'reference_no' => $reference,
            'created_by' => $userId,
        ]);
    }
}
