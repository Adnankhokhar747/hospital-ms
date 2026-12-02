<?php

namespace App\Http\Controllers\Hrm;

use App\Http\Controllers\Controller;
use App\Models\Attendance;
use App\Models\AuditLog;
use App\Models\Department;
use App\Models\Doctor;
use App\Models\Employee;
use App\Models\LeaveType;
use App\Models\User;
use App\Services\HrmService;
use App\Services\LimitGuard;
use App\Support\Tenant;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class EmployeeController extends Controller
{
    public function __construct(protected HrmService $hrm) {}

    public function index(Request $request)
    {
        $status = $request->input('status', 'active');

        return Employee::with('department:id,name', 'components')
            ->when($status !== 'all', fn ($q) => $q->where('status', $status))
            ->when($request->department_id, fn ($q, $d) => $q->where('department_id', $d))
            ->when($request->search, fn ($q, $s) => $q->where(fn ($q) => $q->where('name', 'like', "%{$s}%")
                ->orWhere('emp_code', 'like', "%{$s}%")->orWhere('phone', 'like', "%{$s}%")->orWhere('cnic', 'like', "%{$s}%")
                ->orWhere('designation', 'like', "%{$s}%")))
            ->orderBy('emp_code')->get()
            ->map(fn (Employee $e) => $e->toArray() + ['monthly_gross' => $e->monthlyGross()]);
    }

    /** Lists the add/edit form needs. */
    public function meta()
    {
        return [
            'next_code' => $this->hrm->nextEmpCode(),
            'departments' => Department::orderBy('name')->get(['id', 'name']),
            'leave_types' => LeaveType::where('is_active', true)->orderBy('id')->get(),
            'users' => User::where('hospital_id', Tenant::id())->orderBy('name')->get(['id', 'name', 'role']),
            'doctors' => Doctor::where('type', 'internal')->orderBy('name')->get(['id', 'name']),
            'usage' => Tenant::get()->usage()['employees'],
            'rules' => [
                'late_grace_minutes' => config('hms.hrm.late_grace_minutes'),
                'lates_per_day_deduction' => config('hms.hrm.lates_per_day_deduction'),
            ],
        ];
    }

    public function show(Request $request, Employee $employee)
    {
        $year = $request->integer('year', (int) today()->year);
        $month = today()->format('Y-m');
        $employee->load('department:id,name', 'components', 'user:id,name,email,role', 'doctor:id,name',
            'advances', 'payslips.run:id,month,status');

        return $employee->toArray() + [
            'monthly_gross' => $employee->monthlyGross(),
            'leave_balance' => $this->hrm->leaveBalance($employee, $year),
            'advance_outstanding' => $this->hrm->advanceOutstanding($employee),
            'next_installment' => $this->hrm->advanceInstallment($employee),
            'this_month' => ['month' => $month] + $this->hrm->monthSummary($employee, $month),
            'recent_attendance' => Attendance::where('employee_id', $employee->id)->orderByDesc('date')->limit(31)->get(),
            'leave_requests' => $employee->leaves()->with('leaveType:id,name')->orderByDesc('from_date')->limit(50)->get(),
        ];
    }

    public function store(Request $request)
    {
        $data = $this->validated($request);
        if ($data['status'] === 'active') {
            LimitGuard::check(Tenant::get(), 'employees');
        }
        $data['emp_code'] = $data['emp_code'] ?: $this->hrm->nextEmpCode();

        $e = DB::transaction(function () use ($data) {
            $components = $data['components'] ?? [];
            unset($data['components']);
            $e = Employee::create($data);
            $e->components()->createMany($components);

            return $e;
        });
        AuditLog::record('employee.created', $e);

        return response()->json($e->load('components'), 201);
    }

    public function update(Request $request, Employee $employee)
    {
        $data = $this->validated($request, $employee);
        if ($data['status'] === 'active' && $employee->status !== 'active') {
            LimitGuard::check(Tenant::get(), 'employees');
        }
        $data['emp_code'] = $data['emp_code'] ?: $employee->emp_code;

        DB::transaction(function () use ($employee, $data) {
            $components = $data['components'] ?? null;
            unset($data['components']);
            $employee->update($data);
            if ($components !== null) {
                $employee->components()->delete();
                $employee->components()->createMany($components);
            }
        });
        AuditLog::record('employee.updated', $employee, $employee->getChanges());

        return $employee->load('components');
    }

    public function destroy(Employee $employee)
    {
        if ($employee->payslips()->exists() || $employee->attendances()->exists() || $employee->advances()->exists()) {
            throw ValidationException::withMessages(['employee' => 'Employee has attendance / salary history. Mark as resigned instead of deleting.']);
        }
        $employee->delete();
        AuditLog::record('employee.deleted', null, ['id' => $employee->id, 'name' => $employee->name]);

        return response()->noContent();
    }

    protected function validated(Request $request, ?Employee $employee = null): array
    {
        $hid = Tenant::id();
        $data = $request->validate([
            'emp_code' => ['nullable', 'string', 'max:30', Rule::unique('employees')->where('hospital_id', $hid)->ignore($employee?->id)],
            'name' => ['required', 'string', 'max:120'],
            'father_name' => ['nullable', 'string', 'max:120'],
            'cnic' => ['nullable', 'string', 'max:20'],
            'phone' => ['nullable', 'string', 'max:30'],
            'email' => ['nullable', 'email', 'max:120'],
            'address' => ['nullable', 'string', 'max:500'],
            'gender' => ['nullable', Rule::in(['male', 'female', 'other'])],
            'dob' => ['nullable', 'date', 'before:today'],
            'department_id' => ['nullable', Rule::exists('departments', 'id')->where('hospital_id', $hid)],
            'designation' => ['nullable', 'string', 'max:100'],
            'employment_type' => ['required', Rule::in(['permanent', 'contract', 'probation', 'part_time'])],
            'join_date' => ['required', 'date'],
            'leave_date' => ['nullable', 'date', 'after_or_equal:join_date'],
            'status' => ['required', Rule::in(['active', 'resigned', 'terminated'])],
            'user_id' => ['nullable', Rule::exists('users', 'id')->where('hospital_id', $hid),
                Rule::unique('employees')->where('hospital_id', $hid)->ignore($employee?->id)],
            'doctor_id' => ['nullable', Rule::exists('doctors', 'id')->where('hospital_id', $hid)],
            'basic_salary' => ['required', 'numeric', 'min:0'],
            'duty_start' => ['nullable', 'date_format:H:i'],
            'duty_end' => ['nullable', 'date_format:H:i'],
            'bank_name' => ['nullable', 'string', 'max:100'],
            'account_no' => ['nullable', 'string', 'max:50'],
            'emergency_contact' => ['nullable', 'string', 'max:120'],
            'notes' => ['nullable', 'string', 'max:1000'],
            'components' => ['nullable', 'array', 'max:20'],
            'components.*.name' => ['required', 'string', 'max:60'],
            'components.*.type' => ['required', Rule::in(['allowance', 'deduction'])],
            'components.*.amount' => ['required', 'numeric', 'min:0'],
        ]);
        if ($data['status'] !== 'active' && empty($data['leave_date'])) {
            throw ValidationException::withMessages(['leave_date' => 'Leaving date is required for resigned / terminated employees.']);
        }
        if ($data['status'] === 'active') {
            $data['leave_date'] = null;
        }
        $data['emp_code'] ??= null;

        return $data;
    }
}
