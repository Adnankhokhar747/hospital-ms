<?php

namespace App\Services;

use App\Models\Doctor;
use App\Models\DoctorPayout;
use App\Models\LabOrder;
use App\Models\Visit;
use App\Support\Tenant;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;

/**
 * Doctor account = earnings (OPD share + referral commission from non-cancelled visits)
 *                + bonuses - deductions - payouts.
 * Positive balance = hospital owes the doctor.
 */
class DoctorAccount
{
    protected const EMPTY = [
        'opd_share' => 0.0, 'opd_count' => 0, 'referral_share' => 0.0, 'referral_count' => 0,
        'lab_share' => 0.0, 'lab_count' => 0, 'bonus' => 0.0, 'deduction' => 0.0, 'paid' => 0.0,
    ];

    /** Totals per doctor id for a date window (null = open ended). */
    public function totals(?string $from, ?string $to, ?array $doctorIds = null): Collection
    {
        $range = function ($q, string $col) use ($from, $to) {
            $q->when($from, fn ($q) => $q->where($col, '>=', $from))
                ->when($to, fn ($q) => $q->where($col, '<=', $to));
        };

        $opd = Visit::where('status', '!=', 'cancelled')->where('doctor_share', '>', 0)
            ->tap(fn ($q) => $range($q, 'visit_date'))
            ->when($doctorIds, fn ($q) => $q->whereIn('doctor_id', $doctorIds))
            ->selectRaw('doctor_id as id, SUM(doctor_share) as amt, COUNT(*) as cnt')
            ->groupBy('doctor_id')->get()->keyBy('id');

        $ref = Visit::where('status', '!=', 'cancelled')->whereNotNull('referred_by_id')->where('referral_share', '>', 0)
            ->tap(fn ($q) => $range($q, 'visit_date'))
            ->when($doctorIds, fn ($q) => $q->whereIn('referred_by_id', $doctorIds))
            ->selectRaw('referred_by_id as id, SUM(referral_share) as amt, COUNT(*) as cnt')
            ->groupBy('referred_by_id')->get()->keyBy('id');

        $lab = LabOrder::where('status', '!=', 'cancelled')->whereNotNull('referred_by_id')->where('referral_share', '>', 0)
            ->tap(fn ($q) => $range($q, 'order_date'))
            ->when($doctorIds, fn ($q) => $q->whereIn('referred_by_id', $doctorIds))
            ->selectRaw('referred_by_id as id, SUM(referral_share) as amt, COUNT(*) as cnt')
            ->groupBy('referred_by_id')->get()->keyBy('id');

        $pay = DoctorPayout::query()
            ->tap(fn ($q) => $range($q, 'payout_date'))
            ->when($doctorIds, fn ($q) => $q->whereIn('doctor_id', $doctorIds))
            ->selectRaw('doctor_id as id, type, SUM(amount) as amt')
            ->groupBy('doctor_id', 'type')->get()->groupBy('id');

        $ids = collect($opd->keys())->merge($ref->keys())->merge($lab->keys())->merge($pay->keys())->merge($doctorIds ?? [])->unique();

        return $ids->mapWithKeys(function ($id) use ($opd, $ref, $lab, $pay) {
            $p = ($pay[$id] ?? collect())->pluck('amt', 'type');
            $row = [
                'opd_share' => round((float) ($opd[$id]->amt ?? 0), 2),
                'opd_count' => (int) ($opd[$id]->cnt ?? 0),
                'referral_share' => round((float) ($ref[$id]->amt ?? 0), 2),
                'referral_count' => (int) ($ref[$id]->cnt ?? 0),
                'lab_share' => round((float) ($lab[$id]->amt ?? 0), 2),
                'lab_count' => (int) ($lab[$id]->cnt ?? 0),
                'bonus' => round((float) ($p['bonus'] ?? 0), 2),
                'deduction' => round((float) ($p['deduction'] ?? 0), 2),
                'paid' => round((float) ($p['payout'] ?? 0), 2),
            ];

            return [$id => $row + ['net' => $this->net($row)]];
        });
    }

    protected function net(array $r): float
    {
        return round($r['opd_share'] + $r['referral_share'] + $r['lab_share'] + $r['bonus'] - $r['deduction'] - $r['paid'], 2);
    }

    /** Summary for all doctors with any activity (or listed ids): opening, period movement, closing. */
    public function summary(string $from, string $to, ?array $doctorIds = null): Collection
    {
        $dayBefore = Carbon::parse($from)->subDay()->toDateString();
        $opening = $this->totals(null, $dayBefore, $doctorIds);
        $period = $this->totals($from, $to, $doctorIds);

        $ids = $opening->keys()->merge($period->keys())->unique();
        $doctors = Doctor::whereIn('id', $ids)->get(['id', 'name', 'type', 'specialization', 'phone'])->keyBy('id');

        return $ids->map(function ($id) use ($opening, $period, $doctors) {
            $open = $opening[$id]['net'] ?? 0.0;
            $p = $period[$id] ?? (self::EMPTY + ['net' => 0.0]);

            return ['doctor' => $doctors[$id] ?? null, 'opening' => $open] + $p + ['closing' => round($open + $p['net'], 2)];
        })
            ->filter(fn ($r) => $r['doctor'])
            ->sortBy(fn ($r) => $r['doctor']->name)
            ->values();
    }

    /** Current payable (all time up to today). */
    public function balance(Doctor $doctor): float
    {
        return (float) ($this->totals(null, null, [$doctor->id])[$doctor->id]['net'] ?? 0);
    }

    /** Day-wise statement with running balance. */
    public function statement(Doctor $doctor, string $from, string $to): array
    {
        $dayBefore = Carbon::parse($from)->subDay()->toDateString();
        $opening = (float) ($this->totals(null, $dayBefore, [$doctor->id])[$doctor->id]['net'] ?? 0);

        $rows = collect();

        Visit::where('doctor_id', $doctor->id)->where('status', '!=', 'cancelled')->where('doctor_share', '>', 0)
            ->whereBetween('visit_date', [$from, $to])
            ->selectRaw('visit_date, SUM(doctor_share) as amt, COUNT(*) as cnt')
            ->groupBy('visit_date')->get()
            ->each(fn ($r) => $rows->push([
                'date' => Carbon::parse($r->visit_date)->toDateString(), 'sort' => 1, 'type' => 'opd_share',
                'description' => "OPD share ({$r->cnt} patients)", 'credit' => round((float) $r->amt, 2), 'debit' => 0.0,
            ]));

        Visit::where('referred_by_id', $doctor->id)->where('status', '!=', 'cancelled')->where('referral_share', '>', 0)
            ->whereBetween('visit_date', [$from, $to])
            ->selectRaw('visit_date, SUM(referral_share) as amt, COUNT(*) as cnt')
            ->groupBy('visit_date')->get()
            ->each(fn ($r) => $rows->push([
                'date' => Carbon::parse($r->visit_date)->toDateString(), 'sort' => 2, 'type' => 'referral',
                'description' => "Referral commission ({$r->cnt} patients)", 'credit' => round((float) $r->amt, 2), 'debit' => 0.0,
            ]));

        LabOrder::where('referred_by_id', $doctor->id)->where('status', '!=', 'cancelled')->where('referral_share', '>', 0)
            ->whereBetween('order_date', [$from, $to])
            ->selectRaw('order_date, SUM(referral_share) as amt, COUNT(*) as cnt')
            ->groupBy('order_date')->get()
            ->each(fn ($r) => $rows->push([
                'date' => Carbon::parse($r->order_date)->toDateString(), 'sort' => 2, 'type' => 'lab',
                'description' => "Lab commission ({$r->cnt} orders)", 'credit' => round((float) $r->amt, 2), 'debit' => 0.0,
            ]));

        DoctorPayout::with('creator:id,name')->where('doctor_id', $doctor->id)
            ->whereBetween('payout_date', [$from, $to])->orderBy('id')->get()
            ->each(fn (DoctorPayout $p) => $rows->push([
                'date' => $p->payout_date->toDateString(), 'sort' => 3, 'type' => $p->type,
                'description' => match ($p->type) {
                    'bonus' => 'Bonus / adjustment',
                    'deduction' => 'Deduction',
                    default => 'Payment to doctor',
                }.($p->notes ? " — {$p->notes}" : ''),
                'voucher_no' => $p->voucher_no, 'payout_id' => $p->id,
                'payment_method' => $p->payment_method, 'reference_no' => $p->reference_no,
                'credit' => $p->type === 'bonus' ? (float) $p->amount : 0.0,
                'debit' => $p->type === 'bonus' ? 0.0 : (float) $p->amount,
                'by' => $p->creator?->name,
            ]));

        $running = $opening;
        $entries = $rows->sortBy([['date', 'asc'], ['sort', 'asc']])->values()->map(function ($r) use (&$running) {
            $running = round($running + $r['credit'] - $r['debit'], 2);
            unset($r['sort']);

            return $r + ['balance' => $running];
        });

        return [
            'doctor' => $doctor,
            'from' => $from,
            'to' => $to,
            'opening_balance' => round($opening, 2),
            'total_credit' => round($entries->sum('credit'), 2),
            'total_debit' => round($entries->sum('debit'), 2),
            'closing_balance' => round($running, 2),
            'current_balance' => $this->balance($doctor),
            'entries' => $entries,
        ];
    }

    /** Patient-wise earning detail (what the statement lines are made of). */
    public function earnings(Doctor $doctor, string $from, string $to): Collection
    {
        $lab = LabOrder::with(['patient:id,mr_no,name', 'items:id,lab_order_id,test_name'])
            ->where('referred_by_id', $doctor->id)->where('status', '!=', 'cancelled')->where('referral_share', '>', 0)
            ->whereBetween('order_date', [$from, $to])
            ->orderBy('order_date')->orderBy('id')
            ->get()
            ->map(fn (LabOrder $o) => [
                'id' => $o->id,
                'date' => $o->order_date->toDateString(),
                'token_no' => $o->order_no,
                'patient' => $o->patient,
                'kind' => 'lab',
                'consultant' => $o->items->pluck('test_name')->implode(', '),
                'net_amount' => (float) $o->net_amount,
                'earning' => (float) $o->referral_share,
            ]);

        return $this->visitEarnings($doctor, $from, $to)->concat($lab)->sortBy('date')->values();
    }

    protected function visitEarnings(Doctor $doctor, string $from, string $to): Collection
    {
        return Visit::with(['patient:id,mr_no,name', 'doctor:id,name', 'referredBy:id,name'])
            ->where('status', '!=', 'cancelled')
            ->whereBetween('visit_date', [$from, $to])
            ->where(fn ($q) => $q->where(fn ($q) => $q->where('doctor_id', $doctor->id)->where('doctor_share', '>', 0))
                ->orWhere(fn ($q) => $q->where('referred_by_id', $doctor->id)->where('referral_share', '>', 0)))
            ->orderBy('visit_date')->orderBy('token_no')
            ->get()
            ->map(fn (Visit $v) => [
                'id' => $v->id,
                'date' => $v->visit_date->toDateString(),
                'token_no' => $v->token_no,
                'patient' => $v->patient,
                'kind' => $v->doctor_id === $doctor->id ? 'opd' : 'referral',
                'consultant' => $v->doctor?->name,
                'net_amount' => (float) $v->net_amount,
                'earning' => (float) ($v->doctor_id === $doctor->id ? $v->doctor_share : $v->referral_share),
            ]);
    }

    public function nextVoucherNo(): string
    {
        $prefix = 'DP-'.now()->format('ym').'-';
        $last = DoctorPayout::where('voucher_no', 'like', $prefix.'%')->orderByDesc('voucher_no')->value('voucher_no');
        $n = $last ? ((int) substr($last, strlen($prefix))) + 1 : 1;

        return $prefix.str_pad((string) $n, 4, '0', STR_PAD_LEFT);
    }
}
