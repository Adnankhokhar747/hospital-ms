<?php

namespace App\Services;

use App\Models\AuditLog;
use App\Models\Attendance;
use App\Models\Department;
use App\Models\Employee;
use App\Models\EmployeeAdvance;
use App\Models\Holiday;
use App\Models\LeaveRequest;
use App\Models\LeaveType;
use App\Models\PayrollRun;
use App\Models\Payslip;
use App\Support\DocNumber;
use App\Support\Tenant;
use Carbon\CarbonPeriod;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class HrmService
{
    /* ------------------------------------------------------------------ setup */

    /** Creates the standard departments and leave types if the hospital has none yet. */
    public function importDefaults(): void
    {
        if (! Department::exists()) {
            foreach (config('hms.hrm.default_departments') as $name) {
                Department::create(['name' => $name]);
            }
        }
        if (! LeaveType::exists()) {
            foreach (config('hms.hrm.default_leave_types') as $t) {
                LeaveType::create($t);
            }
        }
    }

    public function nextEmpCode(): string
    {
        $codes = Employee::where('emp_code', 'like', 'EMP-%')->pluck('emp_code');
        $max = $codes->map(fn ($c) => (int) substr($c, 4))->max() ?? 0;

        return 'EMP-'.str_pad((string) ($max + 1), 4, '0', STR_PAD_LEFT);
    }

    /* ------------------------------------------------------------- attendance */

    /** Present + check-in after duty start (plus grace) = late. */
    public function deriveStatus(Employee $e, string $status, ?string $checkIn): string
    {
        if ($status === 'present' && $checkIn && $e->duty_start) {
            $limit = Carbon::createFromFormat('H:i', $e->duty_start)->addMinutes((int) config('hms.hrm.late_grace_minutes', 15));
            if (Carbon::createFromFormat('H:i', $checkIn)->gt($limit)) {
                return 'late';
            }
        }

        return $status;
    }

    /**
     * Saves attendance for one date. Rows: [{employee_id, status, check_in?, check_out?, note?}].
     * Days covered by an approved leave are left alone (change the leave instead).
     */
    public function markAttendance(string $date, array $rows, int $userId): array
    {
        $employees = Employee::whereIn('id', collect($rows)->pluck('employee_id'))->get()->keyBy('id');
        $saved = 0;
        $skipped = [];

        DB::transaction(function () use ($date, $rows, $userId, $employees, &$saved, &$skipped) {
            foreach ($rows as $row) {
                $e = $employees->get($row['employee_id']);
                if (! $e) {
                    throw ValidationException::withMessages(['employee_id' => 'Employee not found.']);
                }
                if ($e->join_date->toDateString() > $date || ($e->leave_date && $e->leave_date->toDateString() < $date)) {
                    $skipped[] = $e->name.' (not employed on this date)';

                    continue;
                }
                $existing = Attendance::where('employee_id', $e->id)->where('date', $date)->first();
                if ($existing?->leave_request_id) {
                    $skipped[] = $e->name.' (on approved leave)';

                    continue;
                }
                if (($row['status'] ?? null) === null || $row['status'] === '') {
                    $existing?->delete(); // clear mark

                    continue;
                }
                Attendance::updateOrCreate(['employee_id' => $e->id, 'date' => $date], [
                    'hospital_id' => $e->hospital_id,
                    'status' => $this->deriveStatus($e, $row['status'], $row['check_in'] ?? null),
                    'check_in' => $row['check_in'] ?? null,
                    'check_out' => $row['check_out'] ?? null,
                    'note' => $row['note'] ?? null,
                    'marked_by' => $userId,
                ]);
                $saved++;
            }
        });

        return ['saved' => $saved, 'skipped' => $skipped];
    }

    /* ------------------------------------------------------------------ leave */

    public function leaveDays(string $from, string $to): int
    {
        return Carbon::parse($from)->diffInDays(Carbon::parse($to)) + 1;
    }

    /** Approved days used per leave type in a calendar year. */
    public function leaveUsed(Employee $e, int $year, ?int $exceptId = null): Collection
    {
        return LeaveRequest::where('employee_id', $e->id)->where('status', 'approved')
            ->whereYear('from_date', $year)
            ->when($exceptId, fn ($q) => $q->where('id', '!=', $exceptId))
            ->get()->groupBy('leave_type_id')->map(fn ($g) => (float) $g->sum('days'));
    }

    public function leaveBalance(Employee $e, int $year): Collection
    {
        $used = $this->leaveUsed($e, $year);

        return LeaveType::where('is_active', true)->orderBy('id')->get()->map(fn (LeaveType $t) => [
            'leave_type_id' => $t->id,
            'name' => $t->name,
            'is_paid' => $t->is_paid,
            'quota' => $t->days_per_year,
            'used' => $used[$t->id] ?? 0,
            'remaining' => $t->days_per_year ? $t->days_per_year - ($used[$t->id] ?? 0) : null,
        ]);
    }

    public function applyLeave(array $data, int $userId): LeaveRequest
    {
        $e = Employee::findOrFail($data['employee_id']);
        $type = LeaveType::findOrFail($data['leave_type_id']);
        $this->assertNoOverlap($e, $data['from_date'], $data['to_date']);

        $leave = LeaveRequest::create([
            'employee_id' => $e->id,
            'leave_type_id' => $type->id,
            'from_date' => $data['from_date'],
            'to_date' => $data['to_date'],
            'days' => $this->leaveDays($data['from_date'], $data['to_date']),
            'reason' => $data['reason'] ?? null,
            'status' => 'pending',
            'created_by' => $userId,
        ]);
        AuditLog::record('leave.applied', $leave);

        return $leave;
    }

    protected function assertNoOverlap(Employee $e, string $from, string $to, ?int $exceptId = null): void
    {
        $clash = LeaveRequest::where('employee_id', $e->id)->whereIn('status', ['pending', 'approved'])
            ->when($exceptId, fn ($q) => $q->where('id', '!=', $exceptId))
            ->where('from_date', '<=', $to)->where('to_date', '>=', $from)->exists();
        if ($clash) {
            throw ValidationException::withMessages(['from_date' => 'This employee already has a leave in these dates.']);
        }
    }

    /** Approve: checks the yearly quota (unless forced) and marks every day as leave in attendance. */
    public function approveLeave(LeaveRequest $leave, int $userId, bool $force = false, ?string $note = null): LeaveRequest
    {
        if ($leave->status !== 'pending') {
            throw ValidationException::withMessages(['status' => 'Only pending leave can be approved.']);
        }
        $e = $leave->employee;
        $type = $leave->leaveType;
        if ($type->days_per_year > 0 && ! $force) {
            $used = $this->leaveUsed($e, $leave->from_date->year)[$type->id] ?? 0;
            if ($used + $leave->days > $type->days_per_year) {
                throw ValidationException::withMessages(['days' => "{$type->name} quota is {$type->days_per_year} days; {$used} already used. Approve anyway or use unpaid leave."]);
            }
        }
        $this->assertNotInFinalizedPayroll($leave->from_date->toDateString(), $leave->to_date->toDateString());

        return DB::transaction(function () use ($leave, $userId, $note, $e) {
            $leave->update(['status' => 'approved', 'decided_by' => $userId, 'decided_at' => now(), 'decision_note' => $note]);
            foreach (CarbonPeriod::create($leave->from_date, $leave->to_date) as $day) {
                Attendance::updateOrCreate(['employee_id' => $e->id, 'date' => $day->toDateString()], [
                    'hospital_id' => $e->hospital_id, 'status' => 'leave', 'leave_request_id' => $leave->id,
                    'check_in' => null, 'check_out' => null, 'note' => $leave->leaveType->name, 'marked_by' => $userId,
                ]);
            }
            AuditLog::record('leave.approved', $leave);

            return $leave->refresh();
        });
    }

    /** Reject a pending leave, or cancel an approved one (its attendance marks are removed). */
    public function closeLeave(LeaveRequest $leave, string $status, int $userId, ?string $note = null): LeaveRequest
    {
        if ($status === 'rejected' && $leave->status !== 'pending') {
            throw ValidationException::withMessages(['status' => 'Only pending leave can be rejected.']);
        }
        if ($status === 'cancelled' && ! in_array($leave->status, ['pending', 'approved'])) {
            throw ValidationException::withMessages(['status' => 'This leave is already closed.']);
        }
        if ($leave->status === 'approved') {
            $this->assertNotInFinalizedPayroll($leave->from_date->toDateString(), $leave->to_date->toDateString());
        }

        return DB::transaction(function () use ($leave, $status, $userId, $note) {
            Attendance::where('leave_request_id', $leave->id)->delete();
            $leave->update(['status' => $status, 'decided_by' => $userId, 'decided_at' => now(), 'decision_note' => $note]);
            AuditLog::record("leave.{$status}", $leave);

            return $leave->refresh();
        });
    }

    protected function assertNotInFinalizedPayroll(string $from, string $to): void
    {
        $months = collect(CarbonPeriod::create(Carbon::parse($from)->startOfMonth(), '1 month', Carbon::parse($to)->startOfMonth()))
            ->map(fn ($d) => $d->format('Y-m'));
        $locked = PayrollRun::whereIn('month', $months)->where('status', 'finalized')->pluck('month');
        if ($locked->isNotEmpty()) {
            throw ValidationException::withMessages(['from_date' => 'Payroll for '.$locked->join(', ').' is finalized. Reopen it first.']);
        }
    }

    /* --------------------------------------------------------------- advances */

    public function giveAdvance(array $data, int $userId): EmployeeAdvance
    {
        if (($data['payment_method'] ?? 'cash') !== 'cash' && empty($data['reference_no'])) {
            throw ValidationException::withMessages(['reference_no' => 'Reference / transaction # is required for non-cash payments.']);
        }
        $e = Employee::findOrFail($data['employee_id']);

        return DocNumber::retry(fn () => EmployeeAdvance::create([
            'employee_id' => $e->id,
            'voucher_no' => DocNumber::next(EmployeeAdvance::class, 'voucher_no', 'ADV', 4),
            'advance_date' => $data['advance_date'] ?? today()->toDateString(),
            'amount' => $data['amount'],
            'installment' => min((float) ($data['installment'] ?? $data['amount']), (float) $data['amount']),
            'payment_method' => $data['payment_method'] ?? 'cash',
            'reference_no' => $data['reference_no'] ?? null,
            'notes' => $data['notes'] ?? null,
            'created_by' => $userId,
        ]));
    }

    /** Recovered so far from salaries (every payslip except the given run). */
    public function advanceRecovered(Employee $e, ?int $exceptRunId = null): float
    {
        return (float) Payslip::where('employee_id', $e->id)
            ->when($exceptRunId, fn ($q) => $q->where('payroll_run_id', '!=', $exceptRunId))
            ->sum('advance_deduction');
    }

    public function advanceOutstanding(Employee $e, ?int $exceptRunId = null): float
    {
        return round((float) EmployeeAdvance::where('employee_id', $e->id)->sum('amount') - $this->advanceRecovered($e, $exceptRunId), 2);
    }

    /** This month's installment: advances are recovered oldest first, each at its own installment. */
    public function advanceInstallment(Employee $e, ?int $exceptRunId = null): float
    {
        $recovered = $this->advanceRecovered($e, $exceptRunId);
        $due = 0.0;
        foreach (EmployeeAdvance::where('employee_id', $e->id)->orderBy('advance_date')->orderBy('id')->get() as $a) {
            $applied = min($recovered, (float) $a->amount);
            $recovered -= $applied;
            $remaining = (float) $a->amount - $applied;
            if ($remaining > 0.009) {
                $due += min((float) $a->installment, $remaining);
            }
        }

        return round($due, 2);
    }

    /* ---------------------------------------------------------------- payroll */

    /** Attendance summary of one employee for a month (only days they were employed). */
    public function monthSummary(Employee $e, string $month): array
    {
        $start = Carbon::parse($month.'-01');
        $end = $start->copy()->endOfMonth();
        $days = $start->daysInMonth;
        $from = $e->join_date->gt($start) ? $e->join_date->copy() : $start->copy();
        $to = $e->leave_date && $e->leave_date->lt($end) ? $e->leave_date->copy() : $end->copy();

        $s = ['days_in_month' => $days, 'not_employed_days' => $days, 'present_days' => 0, 'late_days' => 0, 'half_days' => 0,
            'absent_days' => 0, 'paid_leave_days' => 0.0, 'unpaid_leave_days' => 0.0, 'off_days' => 0, 'holidays' => 0, 'unmarked_days' => 0];
        if ($from->gt($to)) {
            return $s;
        }

        $marks = Attendance::where('employee_id', $e->id)->whereBetween('date', [$from->toDateString(), $to->toDateString()])->get()
            ->keyBy(fn ($a) => $a->date->toDateString());
        $holidays = Holiday::whereBetween('date', [$from->toDateString(), $to->toDateString()])->pluck('date')
            ->map(fn ($d) => Carbon::parse($d)->toDateString())->flip();
        $leaveTypes = LeaveRequest::whereIn('id', $marks->pluck('leave_request_id')->filter()->unique())
            ->with('leaveType:id,is_paid')->get()->keyBy('id');

        $employed = 0;
        foreach (CarbonPeriod::create($from, $to) as $day) {
            $employed++;
            $d = $day->toDateString();
            $a = $marks->get($d);
            match ($a?->status) {
                'present' => $s['present_days']++,
                'late' => [$s['present_days']++, $s['late_days']++],
                'half_day' => $s['half_days']++,
                'absent' => $s['absent_days']++,
                'off' => $s['off_days']++,
                'leave' => ($leaveTypes->get($a->leave_request_id)?->leaveType?->is_paid ?? true)
                    ? $s['paid_leave_days']++ : $s['unpaid_leave_days']++,
                default => isset($holidays[$d]) ? $s['holidays']++ : $s['unmarked_days']++,
            };
        }
        $s['not_employed_days'] = $days - $employed;

        return $s;
    }

    /** Builds (or rebuilds) a draft payroll for a month. Manual bonus / other deduction / remarks are kept. */
    public function generatePayroll(string $month, int $userId): PayrollRun
    {
        $start = Carbon::parse($month.'-01');
        $end = $start->copy()->endOfMonth();
        if ($start->gt(today())) {
            throw ValidationException::withMessages(['month' => 'Cannot run payroll for a future month.']);
        }

        return DB::transaction(function () use ($month, $start, $end, $userId) {
            $run = PayrollRun::firstOrCreate(['month' => $month], ['days_in_month' => $start->daysInMonth, 'created_by' => $userId]);
            if ($run->status === 'finalized') {
                throw ValidationException::withMessages(['month' => 'Payroll for this month is finalized. Reopen it to make changes.']);
            }
            $existing = $run->payslips()->get()->keyBy('employee_id');

            $employees = Employee::with('components')
                ->where('join_date', '<=', $end->toDateString())
                ->where(fn ($q) => $q->whereNull('leave_date')->orWhere('leave_date', '>=', $start->toDateString()))
                ->where(fn ($q) => $q->where('status', 'active')->orWhereNotNull('leave_date'))
                ->orderBy('emp_code')->get();

            // employees no longer in this month's payroll
            $run->payslips()->whereNotIn('employee_id', $employees->pluck('id'))->delete();

            // existing slips are recalculated in place (same id / slip number); manual bonus, deduction, remarks kept
            $prefix = 'SAL-'.$start->format('ym').'-';
            $seq = (int) $existing->map(fn ($s) => (int) substr($s->slip_no, strlen($prefix)))->max();
            foreach ($employees as $e) {
                $old = $existing->get($e->id);
                $slip = $this->buildSlip($e, $month, $run->id, (float) ($old?->bonus ?? 0), (float) ($old?->other_deduction ?? 0));
                if ($old) {
                    $old->update($slip);

                    continue;
                }
                Payslip::create($slip + [
                    'payroll_run_id' => $run->id,
                    'employee_id' => $e->id,
                    'slip_no' => $prefix.str_pad((string) ++$seq, 4, '0', STR_PAD_LEFT),
                    'month' => $month,
                ]);
            }
            $this->refreshRunTotals($run);
            AuditLog::record('payroll.generated', $run);

            return $run->refresh();
        });
    }

    /** Salary maths for one employee. */
    public function buildSlip(Employee $e, string $month, ?int $runId, float $bonus = 0, float $other = 0): array
    {
        $s = $this->monthSummary($e, $month);
        $allowances = $e->components->where('type', 'allowance')->map(fn ($c) => ['name' => $c->name, 'amount' => (float) $c->amount])->values()->all();
        $fixed = $e->components->where('type', 'deduction')->map(fn ($c) => ['name' => $c->name, 'amount' => (float) $c->amount])->values()->all();
        $basic = (float) $e->basic_salary;
        $totalAllow = array_sum(array_column($allowances, 'amount'));
        $monthly = $basic + $totalAllow;
        $perDay = $s['days_in_month'] ? $monthly / $s['days_in_month'] : 0;

        $cutDays = $s['absent_days'] + $s['unpaid_leave_days'] + $s['half_days'] * 0.5 + $s['not_employed_days'];
        $lateRule = (int) config('hms.hrm.lates_per_day_deduction', 3);
        $lateCutDays = $lateRule > 0 ? intdiv($s['late_days'], $lateRule) : 0;

        $gross = round($monthly + $bonus, 2);
        $attendanceCut = round($perDay * $cutDays, 2);
        $lateCut = round($perDay * $lateCutDays, 2);
        $fixedCut = round(array_sum(array_column($fixed, 'amount')), 2);
        $beforeAdvance = $gross - $attendanceCut - $lateCut - $fixedCut - $other;
        // never recover more than what is left in the salary
        $advance = round(max(0, min($this->advanceInstallment($e, $runId), $beforeAdvance)), 2);
        $totalDed = round($attendanceCut + $lateCut + $fixedCut + $other + $advance, 2);

        return [
            'days_in_month' => $s['days_in_month'],
            'payable_days' => max(0, $s['days_in_month'] - $cutDays - $lateCutDays),
            'present_days' => $s['present_days'] + $s['unmarked_days'],
            'late_days' => $s['late_days'],
            'half_days' => $s['half_days'],
            'absent_days' => $s['absent_days'],
            'paid_leave_days' => $s['paid_leave_days'],
            'unpaid_leave_days' => $s['unpaid_leave_days'],
            'not_employed_days' => $s['not_employed_days'],
            'basic' => $basic,
            'allowances' => $allowances,
            'fixed_deductions' => $fixed,
            'total_allowances' => round($totalAllow, 2),
            'bonus' => round($bonus, 2),
            'gross' => $gross,
            'attendance_deduction' => $attendanceCut,
            'late_deduction' => $lateCut,
            'advance_deduction' => $advance,
            'other_deduction' => round($other, 2),
            'total_deductions' => $totalDed,
            'net' => round(max(0, $gross - $totalDed), 2),
        ];
    }

    /** Edit bonus / other deduction / remarks on a draft slip. */
    public function updateSlip(Payslip $slip, array $data): Payslip
    {
        if ($slip->run->status !== 'draft') {
            throw ValidationException::withMessages(['status' => 'Payroll is finalized. Reopen it to edit slips.']);
        }
        $e = $slip->employee()->with('components')->first();
        $slip->update($this->buildSlip($e, $slip->month, $slip->payroll_run_id,
            (float) ($data['bonus'] ?? $slip->bonus), (float) ($data['other_deduction'] ?? $slip->other_deduction))
            + ['remarks' => array_key_exists('remarks', $data) ? $data['remarks'] : $slip->remarks]);
        $this->refreshRunTotals($slip->run);

        return $slip->refresh();
    }

    public function refreshRunTotals(PayrollRun $run): void
    {
        $slips = $run->payslips()->get();
        $run->update([
            'gross' => round((float) $slips->sum('gross'), 2),
            'deductions' => round((float) $slips->sum('total_deductions'), 2),
            'net' => round((float) $slips->sum('net'), 2),
        ]);
    }

    public function finalize(PayrollRun $run, int $userId): PayrollRun
    {
        if ($run->status !== 'draft') {
            throw ValidationException::withMessages(['status' => 'Already finalized.']);
        }
        if (! $run->payslips()->exists()) {
            throw ValidationException::withMessages(['status' => 'No payslips to finalize.']);
        }
        $run->update(['status' => 'finalized', 'finalized_by' => $userId, 'finalized_at' => now()]);
        AuditLog::record('payroll.finalized', $run);

        return $run;
    }

    public function reopen(PayrollRun $run): PayrollRun
    {
        if ($run->status !== 'finalized') {
            throw ValidationException::withMessages(['status' => 'Payroll is not finalized.']);
        }
        if ($run->payslips()->where('status', 'paid')->exists()) {
            throw ValidationException::withMessages(['status' => 'Some salaries are already paid; payroll cannot be reopened.']);
        }
        $run->update(['status' => 'draft', 'finalized_by' => null, 'finalized_at' => null]);
        AuditLog::record('payroll.reopened', $run);

        return $run;
    }

    /** Pay one or more finalized, unpaid slips. */
    public function paySlips(Collection $slips, array $data, int $userId): int
    {
        $method = $data['payment_method'];
        if ($method !== 'cash' && empty($data['reference_no'])) {
            throw ValidationException::withMessages(['reference_no' => 'Reference / transaction # is required for non-cash payments.']);
        }

        return DB::transaction(function () use ($slips, $data, $method, $userId) {
            $n = 0;
            foreach ($slips as $slip) {
                if ($slip->run->status !== 'finalized') {
                    throw ValidationException::withMessages(['status' => 'Finalize the payroll before paying salaries.']);
                }
                if ($slip->status === 'paid') {
                    continue;
                }
                $slip->update([
                    'status' => 'paid', 'paid_date' => $data['paid_date'] ?? today()->toDateString(), 'payment_method' => $method,
                    'reference_no' => $data['reference_no'] ?? null, 'paid_by' => $userId,
                ]);
                $n++;
            }
            AuditLog::record('payroll.paid', null, ['slips' => $slips->pluck('id'), 'method' => $method]);

            return $n;
        });
    }
}
