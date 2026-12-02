<?php

namespace App\Http\Controllers\Hrm;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\PayrollRun;
use App\Models\Payslip;
use App\Services\HrmService;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class PayrollController extends Controller
{
    public function __construct(protected HrmService $hrm) {}

    public function index()
    {
        return PayrollRun::with('creator:id,name', 'finalizer:id,name')
            ->withCount(['payslips', 'payslips as paid_count' => fn ($q) => $q->where('status', 'paid')])
            ->withSum(['payslips as paid_amount' => fn ($q) => $q->where('status', 'paid')], 'net')
            ->orderByDesc('month')->get();
    }

    public function show(PayrollRun $run)
    {
        return $run->load('creator:id,name', 'finalizer:id,name',
            'payslips.employee:id,emp_code,name,designation,department_id,bank_name,account_no',
            'payslips.employee.department:id,name', 'payslips.payer:id,name');
    }

    public function generate(Request $request)
    {
        $data = $request->validate(['month' => ['required', 'date_format:Y-m']]);

        return response()->json($this->show($this->hrm->generatePayroll($data['month'], $request->user()->id)), 201);
    }

    public function finalize(Request $request, PayrollRun $run)
    {
        return $this->show($this->hrm->finalize($run, $request->user()->id));
    }

    public function reopen(PayrollRun $run)
    {
        return $this->show($this->hrm->reopen($run));
    }

    public function destroy(PayrollRun $run)
    {
        if ($run->status !== 'draft') {
            throw ValidationException::withMessages(['status' => 'Only a draft payroll can be deleted.']);
        }
        $run->delete();
        AuditLog::record('payroll.deleted', null, ['month' => $run->month]);

        return response()->noContent();
    }

    public function slip(Payslip $slip)
    {
        return $slip->load('run:id,month,status', 'employee:id,emp_code,name,father_name,cnic,designation,department_id,join_date,bank_name,account_no',
            'employee.department:id,name', 'payer:id,name');
    }

    public function updateSlip(Request $request, Payslip $slip)
    {
        $data = $request->validate([
            'bonus' => ['nullable', 'numeric', 'min:0'],
            'other_deduction' => ['nullable', 'numeric', 'min:0'],
            'remarks' => ['nullable', 'string', 'max:255'],
        ]);

        return $this->hrm->updateSlip($slip, $data)->load('employee:id,emp_code,name,designation,department_id', 'employee.department:id,name');
    }

    /** Pay selected slips (slip_ids) or every unpaid slip of the run. */
    public function pay(Request $request, PayrollRun $run)
    {
        $data = $request->validate([
            'slip_ids' => ['nullable', 'array'],
            'slip_ids.*' => ['integer'],
            'payment_method' => ['required', Rule::in(config('hms.payment_methods'))],
            'reference_no' => ['nullable', 'string', 'max:100'],
            'paid_date' => ['nullable', 'date', 'before_or_equal:today'],
        ]);
        $slips = $run->payslips()->with('run')->where('status', 'unpaid')
            ->when($data['slip_ids'] ?? null, fn ($q, $ids) => $q->whereIn('id', $ids))->get();
        if ($slips->isEmpty()) {
            throw ValidationException::withMessages(['slip_ids' => 'No unpaid slips selected.']);
        }
        $n = $this->hrm->paySlips($slips, $data, $request->user()->id);

        return ['paid' => $n, 'run' => $this->show($run->refresh())];
    }
}
