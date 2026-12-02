<?php

namespace App\Services;

use App\Models\AuditLog;
use App\Models\Doctor;
use App\Models\LedgerEntry;
use App\Models\Patient;
use App\Models\Visit;
use App\Support\Tenant;
use Illuminate\Database\QueryException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class OpdService
{
    public function nextMrNo(): string
    {
        $hospital = Tenant::get();
        $prefix = strtoupper($hospital->code);
        $n = Patient::count() + 1;

        do {
            $mr = sprintf('%s-%06d', $prefix, $n++);
        } while (Patient::where('mr_no', $mr)->exists());

        return $mr;
    }

    /** Fee the doctor charges this patient today (follow-up fee if within follow-up days). */
    public function feeFor(Doctor $doctor, Patient $patient, ?string $date = null): array
    {
        $date = Carbon::parse($date ?? today());

        if ($doctor->followup_days > 0) {
            $last = Visit::where('patient_id', $patient->id)
                ->where('doctor_id', $doctor->id)
                ->where('status', '!=', 'cancelled')
                ->where('visit_date', '<', $date->toDateString())
                ->max('visit_date');

            if ($last && Carbon::parse($last)->diffInDays($date) <= $doctor->followup_days) {
                return ['visit_type' => 'followup', 'fee' => (float) $doctor->followup_fee, 'last_visit' => $last];
            }
        }

        return ['visit_type' => 'new', 'fee' => (float) $doctor->consultation_fee, 'last_visit' => null];
    }

    /**
     * Book an OPD token. $data: patient_id, doctor_id, referred_by_id?, discount?, paid_amount?,
     * payment_method?, reference_no?, complaint?, fee? (override, admin only)
     */
    public function book(array $data, int $userId): Visit
    {
        $doctor = Doctor::where('type', 'internal')->where('is_active', true)->findOrFail($data['doctor_id']);
        $patient = Patient::findOrFail($data['patient_id']);
        $date = today()->toDateString();

        $feeInfo = $this->feeFor($doctor, $patient, $date);
        $fee = isset($data['fee']) ? (float) $data['fee'] : $feeInfo['fee'];
        $panel = ! empty($data['bill_to_panel']) ? app(PanelService::class)->panelFor($patient) : null;
        // panel patients get the agreed panel discount unless a discount was entered
        $discount = $panel && empty($data['discount']) ? round($fee * (float) $panel->discount_percent / 100, 2) : (float) ($data['discount'] ?? 0);
        $discount = min($discount, $fee);
        $net = round($fee - $discount, 2);
        $paid = min((float) ($data['paid_amount'] ?? ($panel ? 0 : $net)), $net);

        $referrer = ! empty($data['referred_by_id']) ? Doctor::findOrFail($data['referred_by_id']) : null;
        if ($referrer && $referrer->id === $doctor->id) {
            $referrer = null; // a doctor can't refer to himself
        }

        for ($attempt = 1; ; $attempt++) {
            try {
                return DB::transaction(function () use ($doctor, $patient, $date, $feeInfo, $fee, $discount, $net, $paid, $referrer, $panel, $data, $userId) {
                    $todayQuery = Visit::where('doctor_id', $doctor->id)->where('visit_date', $date)->lockForUpdate();

                    if ($doctor->daily_token_limit) {
                        $active = (clone $todayQuery)->where('status', '!=', 'cancelled')->count();
                        if ($active >= $doctor->daily_token_limit) {
                            throw ValidationException::withMessages(['doctor_id' => "{$doctor->displayName()} has reached today's token limit ({$doctor->daily_token_limit})."]);
                        }
                    }

                    $tokenNo = ((int) (clone $todayQuery)->max('token_no')) + 1;

                    $visit = Visit::create([
                        'patient_id' => $patient->id,
                        'doctor_id' => $doctor->id,
                        'referred_by_id' => $referrer?->id,
                        'visit_date' => $date,
                        'token_no' => $tokenNo,
                        'visit_type' => $feeInfo['visit_type'],
                        'fee' => $fee,
                        'discount' => $discount,
                        'net_amount' => $net,
                        'paid_amount' => $paid,
                        'doctor_share' => Doctor::calcShare($doctor->opd_share_type, (float) $doctor->opd_share_value, $net),
                        'referral_share' => $referrer
                            ? Doctor::calcShare($referrer->referral_share_type, (float) $referrer->referral_share_value, $net)
                            : 0,
                        'status' => 'waiting',
                        'complaint' => $data['complaint'] ?? null,
                        'created_by' => $userId,
                        'panel_id' => $panel?->id,
                    ]);

                    $this->ledger($visit, 'charge', "OPD {$feeInfo['visit_type']} - {$doctor->displayName()} (Token #{$tokenNo})", debit: $fee, userId: $userId);
                    if ($discount > 0) {
                        $this->ledger($visit, 'discount', 'OPD discount', credit: $discount, userId: $userId);
                    }
                    if ($paid > 0) {
                        $this->ledger($visit, 'payment', 'OPD fee received', credit: $paid, userId: $userId,
                            method: $data['payment_method'] ?? 'cash', reference: $data['reference_no'] ?? null);
                    }

                    if ($panel) {
                        app(PanelService::class)->bill($panel, $patient, $visit, 'opd', $net - $paid, "OPD token #{$tokenNo} {$doctor->displayName()}", $userId);
                    }

                    AuditLog::record('visit.created', $visit, ['token' => $tokenNo, 'net' => $net, 'discount' => $discount]);

                    // payment method is kept on the ledger entry; echo it back so the token slip can show it
                    $visit->setAttribute('payment_method', $paid > 0 ? ($data['payment_method'] ?? 'cash') : null);

                    return $visit->load('patient', 'doctor', 'referredBy', 'creator:id,name', 'panel:id,name');
                });
            } catch (QueryException $e) {
                // Two receptionists booked the same token at the same moment: retry with the next number.
                if ($attempt >= 3 || ! str_contains(strtolower($e->getMessage()), 'unique')) {
                    throw $e;
                }
            }
        }
    }

    /** Cancel a token: reverse the charge and refund what was paid. */
    public function cancel(Visit $visit, int $userId, ?string $reason = null): Visit
    {
        if ($visit->status === 'cancelled') {
            return $visit;
        }

        return DB::transaction(function () use ($visit, $userId, $reason) {
            $visit->update(['status' => 'cancelled']);

            $this->ledger($visit, 'cancel', "OPD token #{$visit->token_no} cancelled".($reason ? ": {$reason}" : ''), credit: (float) $visit->net_amount, userId: $userId);
            app(PanelService::class)->reverse($visit, $userId);
            if ((float) $visit->paid_amount > 0) {
                $this->ledger($visit, 'refund', 'OPD fee refunded', debit: (float) $visit->paid_amount, userId: $userId, method: 'cash');
            }

            AuditLog::record('visit.cancelled', $visit, ['reason' => $reason]);

            return $visit;
        });
    }

    public function ledger(Visit $visit, string $type, string $description, float $debit = 0, float $credit = 0,
        ?int $userId = null, ?string $method = null, ?string $reference = null): LedgerEntry
    {
        return LedgerEntry::create([
            'patient_id' => $visit->patient_id,
            'entry_date' => today()->toDateString(),
            'entry_type' => $type,
            'module' => 'opd',
            'source_type' => Visit::class,
            'source_id' => $visit->id,
            'description' => $description,
            'debit' => $debit,
            'credit' => $credit,
            'payment_method' => $method,
            'reference_no' => $reference,
            'created_by' => $userId,
        ]);
    }
}
