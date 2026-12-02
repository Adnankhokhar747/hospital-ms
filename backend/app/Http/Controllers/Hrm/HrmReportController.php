<?php

namespace App\Http\Controllers\Hrm;

use App\Http\Controllers\Controller;
use App\Models\Attendance;
use App\Models\Employee;
use App\Models\EmployeeAdvance;
use App\Models\LeaveRequest;
use App\Models\PayrollRun;
use App\Models\Payslip;
use App\Services\HrmService;
use App\Support\Tenant;
use Illuminate\Http\Request;

class HrmReportController extends Controller
{
    public function dashboard()
    {
        $today = today()->toDateString();
        $marks = Attendance::where('date', $today)->get()->countBy('status');
        $active = Employee::where('status', 'active')->count();

        return [
            'employees' => $active,
            'limit' => Tenant::get()->max_employees,
            'present' => ($marks['present'] ?? 0) + ($marks['late'] ?? 0) + ($marks['half_day'] ?? 0),
            'late' => $marks['late'] ?? 0,
            'absent' => $marks['absent'] ?? 0,
            'on_leave' => $marks['leave'] ?? 0,
            'not_marked' => max(0, $active - $marks->sum()),
            'pending_leaves' => LeaveRequest::where('status', 'pending')->count(),
            'unpaid_salaries' => round((float) Payslip::where('status', 'unpaid')
                ->whereHas('run', fn ($q) => $q->where('status', 'finalized'))->sum('net'), 2),
            'last_payroll' => PayrollRun::orderByDesc('month')->first(['id', 'month', 'status', 'net']),
            'monthly_salary_bill' => round(Employee::with('components')->where('status', 'active')->get()->sum(fn ($e) => $e->monthlyGross()), 2),
        ];
    }

    /** Salaries and advances actually paid in a date range. */
    public function payments(Request $request)
    {
        $request->validate(['from' => ['nullable', 'date'], 'to' => ['nullable', 'date']]);
        $from = $request->input('from', today()->startOfMonth()->toDateString());
        $to = $request->input('to', today()->toDateString());

        $slips = Payslip::with('employee:id,emp_code,name', 'payer:id,name')->where('status', 'paid')
            ->whereBetween('paid_date', [$from, $to])->orderBy('paid_date')->get();
        $advances = EmployeeAdvance::with('employee:id,emp_code,name', 'creator:id,name')
            ->whereBetween('advance_date', [$from, $to])->orderBy('advance_date')->get();

        return [
            'from' => $from, 'to' => $to,
            'salaries' => round((float) $slips->sum('net'), 2),
            'advances' => round((float) $advances->sum('amount'), 2),
            'by_method' => $slips->groupBy('payment_method')->map(fn ($g) => round((float) $g->sum('net'), 2)),
            'slips' => $slips,
            'advance_rows' => $advances,
        ];
    }

    /** Department-wise salary cost from a month's payroll. */
    public function departmentCost(Request $request)
    {
        $request->validate(['month' => ['nullable', 'date_format:Y-m']]);
        $month = $request->input('month', today()->format('Y-m'));
        $run = PayrollRun::where('month', $month)->first();
        $slips = $run ? $run->payslips()->with('employee.department:id,name')->get() : collect();

        $rows = $slips->groupBy(fn ($s) => $s->employee?->department?->name ?? 'No department')->map(fn ($g, $dept) => [
            'department' => $dept,
            'employees' => $g->count(),
            'gross' => round((float) $g->sum('gross'), 2),
            'deductions' => round((float) $g->sum('total_deductions'), 2),
            'net' => round((float) $g->sum('net'), 2),
        ])->sortBy('department')->values();

        return ['month' => $month, 'run' => $run?->only(['id', 'status']), 'rows' => $rows,
            'gross' => round($rows->sum('gross'), 2), 'deductions' => round($rows->sum('deductions'), 2), 'net' => round($rows->sum('net'), 2)];
    }

    public function leaveBalances(Request $request, HrmService $hrm)
    {
        $year = $request->integer('year', (int) today()->year);

        return Employee::where('status', 'active')->orderBy('emp_code')->get(['id', 'emp_code', 'name', 'designation'])
            ->map(fn ($e) => ['employee' => $e, 'balance' => $hrm->leaveBalance($e, $year)]);
    }
}
