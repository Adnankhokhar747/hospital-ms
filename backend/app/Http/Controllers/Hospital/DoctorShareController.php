<?php

namespace App\Http\Controllers\Hospital;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Doctor;
use App\Models\DoctorPayout;
use App\Services\DoctorAccount;
use Illuminate\Database\QueryException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/** Doctor share, referral commission, payouts and doctor statements. */
class DoctorShareController extends Controller
{
    public function __construct(protected DoctorAccount $account) {}

    protected function range(Request $request): array
    {
        $request->validate(['from' => ['nullable', 'date'], 'to' => ['nullable', 'date', 'after_or_equal:from']]);

        return [
            $request->input('from', today()->startOfMonth()->toDateString()),
            $request->input('to', today()->toDateString()),
        ];
    }

    /** A doctor login may only see the doctor profile(s) linked to him. */
    protected function authorizeDoctor(Request $request, Doctor $doctor): void
    {
        $user = $request->user();
        if ($user->role === 'doctor') {
            abort_unless($doctor->user_id === $user->id, 403, 'You can only see your own account.');
        } else {
            abort_unless(in_array($user->role, ['hospital_admin', 'accountant'], true), 403);
        }
    }

    public function summary(Request $request)
    {
        [$from, $to] = $this->range($request);
        $rows = $this->account->summary($from, $to);

        $sum = fn ($k) => round((float) $rows->sum($k), 2);

        return [
            'from' => $from,
            'to' => $to,
            'rows' => $rows,
            'totals' => [
                'opening' => $sum('opening'), 'opd_share' => $sum('opd_share'), 'referral_share' => $sum('referral_share'),
                'lab_share' => $sum('lab_share'), 'bonus' => $sum('bonus'), 'deduction' => $sum('deduction'), 'paid' => $sum('paid'), 'closing' => $sum('closing'),
            ],
        ];
    }

    public function statement(Request $request, Doctor $doctor)
    {
        $this->authorizeDoctor($request, $doctor);
        [$from, $to] = $this->range($request);

        return $this->account->statement($doctor, $from, $to);
    }

    public function earnings(Request $request, Doctor $doctor)
    {
        $this->authorizeDoctor($request, $doctor);
        [$from, $to] = $this->range($request);
        $rows = $this->account->earnings($doctor, $from, $to);

        return [
            'doctor' => $doctor,
            'from' => $from,
            'to' => $to,
            'rows' => $rows,
            'total' => round((float) $rows->sum('earning'), 2),
        ];
    }

    /** Doctor login: which doctor profiles belong to me. */
    public function me(Request $request)
    {
        return Doctor::where('user_id', $request->user()->id)->get(['id', 'name', 'type', 'specialization'])
            ->map(fn (Doctor $d) => $d->toArray() + ['balance' => $this->account->balance($d)]);
    }

    public function payouts(Request $request)
    {
        [$from, $to] = $this->range($request);

        return DoctorPayout::with(['doctor:id,name,type', 'creator:id,name'])
            ->whereBetween('payout_date', [$from, $to])
            ->when($request->doctor_id, fn ($q, $id) => $q->where('doctor_id', $id))
            ->when($request->type, fn ($q, $t) => $q->where('type', $t))
            ->orderByDesc('payout_date')->orderByDesc('id')
            ->get();
    }

    public function showPayout(DoctorPayout $payout)
    {
        $payout->load(['doctor', 'creator:id,name']);

        return $payout->toArray() + ['balance_now' => $this->account->balance($payout->doctor)];
    }

    public function storePayout(Request $request)
    {
        $data = $request->validate([
            'doctor_id' => ['required', 'integer'],
            'type' => ['required', Rule::in(['payout', 'bonus', 'deduction'])],
            'amount' => ['required', 'numeric', 'gt:0'],
            'payout_date' => ['nullable', 'date', 'before_or_equal:today'],
            'payment_method' => ['nullable', Rule::in(config('hms.payment_methods'))],
            'reference_no' => ['nullable', 'string', 'max:100'],
            'period_from' => ['nullable', 'date'],
            'period_to' => ['nullable', 'date', 'after_or_equal:period_from'],
            'notes' => ['nullable', 'string', 'max:500'],
            'allow_advance' => ['boolean'],
        ]);

        $doctor = Doctor::findOrFail($data['doctor_id']);
        $balance = $this->account->balance($doctor);

        if ($data['type'] !== 'bonus' && $data['amount'] > $balance + 0.009 && ! $request->boolean('allow_advance')) {
            abort(422, sprintf('Amount is more than the payable balance (Rs %s). Tick "advance" to pay more.', number_format($balance, 2)));
        }
        if ($data['type'] === 'payout') {
            $data['payment_method'] ??= 'cash';
            abort_if($data['payment_method'] !== 'cash' && empty($data['reference_no']), 422, 'Reference / transaction # is required for non-cash payments.');
        } else {
            $data['payment_method'] = null;
        }

        unset($data['allow_advance']);
        $data['payout_date'] ??= today()->toDateString();
        $data['created_by'] = $request->user()->id;

        for ($attempt = 1; ; $attempt++) {
            try {
                $payout = DB::transaction(function () use ($data) {
                    $data['voucher_no'] = $this->account->nextVoucherNo();

                    return DoctorPayout::create($data);
                });
                break;
            } catch (QueryException $e) {
                if ($attempt >= 3 || ! str_contains(strtolower($e->getMessage()), 'unique')) {
                    throw $e;
                }
            }
        }

        AuditLog::record("doctor_payout.{$payout->type}", $payout, ['amount' => $payout->amount, 'doctor_id' => $doctor->id]);

        return response()->json($this->showPayout($payout), 201);
    }

    public function destroyPayout(DoctorPayout $payout)
    {
        AuditLog::record('doctor_payout.deleted', $payout, $payout->only(['voucher_no', 'doctor_id', 'type', 'amount', 'payout_date']));
        $payout->delete();

        return response()->noContent();
    }
}
