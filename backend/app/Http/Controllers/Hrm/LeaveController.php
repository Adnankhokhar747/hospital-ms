<?php

namespace App\Http\Controllers\Hrm;

use App\Http\Controllers\Controller;
use App\Models\Employee;
use App\Models\LeaveRequest;
use App\Services\HrmService;
use App\Support\Tenant;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class LeaveController extends Controller
{
    public function __construct(protected HrmService $hrm) {}

    public function index(Request $request)
    {
        return LeaveRequest::with('employee:id,emp_code,name,designation', 'leaveType:id,name,is_paid', 'decider:id,name', 'creator:id,name')
            ->when($request->status, fn ($q, $s) => $q->where('status', $s))
            ->when($request->employee_id, fn ($q, $id) => $q->where('employee_id', $id))
            ->when($request->year, fn ($q, $y) => $q->whereYear('from_date', $y))
            ->orderByRaw("CASE WHEN status = 'pending' THEN 0 ELSE 1 END")
            ->orderByDesc('from_date')->limit(500)->get();
    }

    public function store(Request $request)
    {
        $hid = Tenant::id();
        $data = $request->validate([
            'employee_id' => ['required', Rule::exists('employees', 'id')->where('hospital_id', $hid)],
            'leave_type_id' => ['required', Rule::exists('leave_types', 'id')->where('hospital_id', $hid)],
            'from_date' => ['required', 'date'],
            'to_date' => ['required', 'date', 'after_or_equal:from_date'],
            'reason' => ['nullable', 'string', 'max:255'],
            'approve' => ['boolean'], // admin / HR entering an already-approved leave
            'force' => ['boolean'],
        ]);
        $leave = $this->hrm->applyLeave($data, $request->user()->id);
        if ($request->boolean('approve')) {
            $leave = $this->hrm->approveLeave($leave, $request->user()->id, $request->boolean('force'));
        }

        return response()->json($leave->load('leaveType:id,name', 'employee:id,name'), 201);
    }

    public function approve(Request $request, LeaveRequest $leave)
    {
        $data = $request->validate(['force' => ['boolean'], 'note' => ['nullable', 'string', 'max:255']]);

        return $this->hrm->approveLeave($leave, $request->user()->id, (bool) ($data['force'] ?? false), $data['note'] ?? null);
    }

    public function reject(Request $request, LeaveRequest $leave)
    {
        $data = $request->validate(['note' => ['nullable', 'string', 'max:255']]);

        return $this->hrm->closeLeave($leave, 'rejected', $request->user()->id, $data['note'] ?? null);
    }

    public function cancel(Request $request, LeaveRequest $leave)
    {
        $data = $request->validate(['note' => ['nullable', 'string', 'max:255']]);

        return $this->hrm->closeLeave($leave, 'cancelled', $request->user()->id, $data['note'] ?? null);
    }

    public function balance(Request $request, Employee $employee)
    {
        return $this->hrm->leaveBalance($employee, $request->integer('year', (int) today()->year));
    }
}
