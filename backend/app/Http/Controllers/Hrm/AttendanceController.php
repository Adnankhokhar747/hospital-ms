<?php

namespace App\Http\Controllers\Hrm;

use App\Http\Controllers\Controller;
use App\Models\Attendance;
use App\Models\Employee;
use App\Models\Holiday;
use App\Services\HrmService;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Validation\Rule;

class AttendanceController extends Controller
{
    public function __construct(protected HrmService $hrm) {}

    protected function employedOn(string $from, string $to)
    {
        return Employee::with('department:id,name')
            ->where('join_date', '<=', $to)
            ->where(fn ($q) => $q->whereNull('leave_date')->orWhere('leave_date', '>=', $from))
            ->where(fn ($q) => $q->where('status', 'active')->orWhereNotNull('leave_date'))
            ->orderBy('emp_code');
    }

    /** One day: every employee working that day with their mark (if any). */
    public function day(Request $request)
    {
        $request->validate(['date' => ['nullable', 'date']]);
        $date = $request->input('date', today()->toDateString());
        $employees = $this->employedOn($date, $date)
            ->when($request->department_id, fn ($q, $d) => $q->where('department_id', $d))
            ->get(['id', 'emp_code', 'name', 'designation', 'department_id', 'duty_start', 'duty_end']);
        $marks = Attendance::where('date', $date)->whereIn('employee_id', $employees->pluck('id'))->get()->keyBy('employee_id');
        $holiday = Holiday::where('date', $date)->first();

        $rows = $employees->map(fn ($e) => ['employee' => $e, 'attendance' => $marks->get($e->id)]);

        return [
            'date' => $date,
            'holiday' => $holiday,
            'rows' => $rows,
            'summary' => $marks->countBy('status'),
        ];
    }

    public function mark(Request $request)
    {
        $data = $request->validate([
            'date' => ['required', 'date', 'before_or_equal:today'],
            'rows' => ['required', 'array', 'min:1'],
            'rows.*.employee_id' => ['required', 'integer'],
            'rows.*.status' => ['nullable', Rule::in(['present', 'absent', 'late', 'half_day', 'off'])],
            'rows.*.check_in' => ['nullable', 'date_format:H:i'],
            'rows.*.check_out' => ['nullable', 'date_format:H:i'],
            'rows.*.note' => ['nullable', 'string', 'max:255'],
        ]);

        return $this->hrm->markAttendance($data['date'], $data['rows'], $request->user()->id);
    }

    /** Monthly sheet: employee x day grid plus each employee's summary. */
    public function sheet(Request $request)
    {
        $request->validate(['month' => ['nullable', 'date_format:Y-m']]);
        $month = $request->input('month', today()->format('Y-m'));
        $start = Carbon::parse($month.'-01');
        $end = $start->copy()->endOfMonth();

        $employees = $this->employedOn($start->toDateString(), $end->toDateString())
            ->when($request->department_id, fn ($q, $d) => $q->where('department_id', $d))
            ->get();
        $marks = Attendance::whereBetween('date', [$start->toDateString(), $end->toDateString()])
            ->whereIn('employee_id', $employees->pluck('id'))->get(['employee_id', 'date', 'status'])
            ->groupBy('employee_id');

        return [
            'month' => $month,
            'days' => $start->daysInMonth,
            'holidays' => Holiday::whereBetween('date', [$start->toDateString(), $end->toDateString()])->get(['date', 'name']),
            'rows' => $employees->map(fn (Employee $e) => [
                'employee' => collect($e->toArray())->only(['id', 'emp_code', 'name', 'designation', 'join_date', 'leave_date'])->all() + ['department' => $e->department?->name],
                'marks' => ($marks->get($e->id) ?? collect())->mapWithKeys(fn ($a) => [(int) $a->date->format('j') => $a->status]),
                'summary' => $this->hrm->monthSummary($e, $month),
            ]),
        ];
    }
}
