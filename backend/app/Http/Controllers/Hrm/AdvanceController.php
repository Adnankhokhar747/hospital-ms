<?php

namespace App\Http\Controllers\Hrm;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Employee;
use App\Models\EmployeeAdvance;
use App\Services\HrmService;
use App\Support\Tenant;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** Salary advances / loans, recovered in installments through payroll. */
class AdvanceController extends Controller
{
    public function __construct(protected HrmService $hrm) {}

    public function index(Request $request)
    {
        $rows = EmployeeAdvance::with('employee:id,emp_code,name', 'creator:id,name')
            ->when($request->employee_id, fn ($q, $id) => $q->where('employee_id', $id))
            ->orderByDesc('advance_date')->orderByDesc('id')->limit(500)->get();

        // outstanding per employee who ever took an advance
        $outstanding = Employee::whereIn('id', EmployeeAdvance::distinct()->pluck('employee_id'))->orderBy('name')->get(['id', 'emp_code', 'name', 'status'])
            ->map(fn (Employee $e) => [
                'employee' => $e,
                'outstanding' => $this->hrm->advanceOutstanding($e),
                'installment' => $this->hrm->advanceInstallment($e),
            ])->values();

        return ['rows' => $rows, 'outstanding' => $outstanding, 'total_outstanding' => round($outstanding->sum('outstanding'), 2)];
    }

    public function store(Request $request)
    {
        $data = $request->validate([
            'employee_id' => ['required', Rule::exists('employees', 'id')->where('hospital_id', Tenant::id())],
            'advance_date' => ['nullable', 'date', 'before_or_equal:today'],
            'amount' => ['required', 'numeric', 'gt:0'],
            'installment' => ['nullable', 'numeric', 'gt:0'],
            'payment_method' => ['required', Rule::in(config('hms.payment_methods'))],
            'reference_no' => ['nullable', 'string', 'max:100'],
            'notes' => ['nullable', 'string', 'max:255'],
        ]);
        $adv = $this->hrm->giveAdvance($data, $request->user()->id);
        AuditLog::record('advance.created', $adv);

        return response()->json($adv->load('employee:id,emp_code,name'), 201);
    }

    /** Only while nothing of it has been recovered through salary. */
    public function destroy(EmployeeAdvance $advance)
    {
        $e = $advance->employee;
        if ($this->hrm->advanceOutstanding($e) - (float) $advance->amount < -0.009) {
            throw ValidationException::withMessages(['advance' => 'Part of this advance is already recovered from salary; it cannot be deleted.']);
        }
        $advance->delete();
        AuditLog::record('advance.deleted', null, ['voucher' => $advance->voucher_no, 'amount' => $advance->amount]);

        return response()->noContent();
    }
}
