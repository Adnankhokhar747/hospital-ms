<?php

namespace App\Http\Controllers\Platform;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Hospital;
use App\Models\Plan;
use App\Models\PlatformInvoice;
use App\Models\PlatformPayment;
use App\Models\PlatformSetting;
use App\Services\BillingService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/** Super admin: plans, hospital invoices & payments, subscription expiry overview, invoice settings. */
class BillingController extends Controller
{
    public function __construct(protected BillingService $billing) {}

    // ---------- overview ----------
    public function summary()
    {
        $hospitals = Hospital::with('plan:id,name')->orderBy('subscription_expires_at')->get();
        $open = PlatformInvoice::whereIn('status', ['unpaid', 'partial']);
        $reminder = (int) PlatformSetting::values()['reminder_days'];

        $row = fn (Hospital $h) => [
            'id' => $h->id, 'name' => $h->name, 'code' => $h->code, 'status' => $h->status, 'plan' => $h->plan?->name,
            'subscription_expires_at' => $h->subscription_expires_at?->toDateString(), 'days_left' => $h->daysLeft(),
            'cycle_price' => $h->cyclePrice(), 'billing_months' => $h->billing_months,
            'outstanding' => round((float) PlatformInvoice::where('hospital_id', $h->id)->whereIn('status', ['unpaid', 'partial'])->sum(DB::raw('total - paid_amount')), 2),
        ];

        // monthly recurring revenue = every active hospital's cycle price spread per month
        $mrr = $hospitals->where('status', 'active')->sum(fn ($h) => $h->cyclePrice() / max(1, $h->billing_months ?: 1));

        return [
            'mrr' => round($mrr, 2),
            'outstanding' => round((float) (clone $open)->sum(DB::raw('total - paid_amount')), 2),
            'overdue_count' => (clone $open)->whereDate('due_date', '<', today())->count(),
            'collected_this_month' => round((float) PlatformPayment::whereBetween('payment_date', [today()->startOfMonth()->toDateString(), today()->toDateString()])->sum('amount'), 2),
            'collected_this_year' => round((float) PlatformPayment::whereYear('payment_date', today()->year)->sum('amount'), 2),
            'reminder_days' => $reminder,
            'expired' => $hospitals->filter(fn ($h) => $h->daysLeft() !== null && $h->daysLeft() < 0)->values()->map($row),
            'expiring' => $hospitals->filter(fn ($h) => $h->daysLeft() !== null && $h->daysLeft() >= 0 && $h->daysLeft() <= $reminder)->values()->map($row),
            'hospitals' => $hospitals->map($row),
        ];
    }

    // ---------- plans ----------
    public function plans()
    {
        return Plan::withCount('hospitals')->orderBy('price')->get();
    }

    public function storePlan(Request $request)
    {
        $plan = Plan::create($this->planData($request));
        AuditLog::record('plan.created', null, ['plan' => $plan->name]);

        return response()->json($plan, 201);
    }

    public function updatePlan(Request $request, Plan $plan)
    {
        $plan->update($this->planData($request));

        return $plan;
    }

    public function destroyPlan(Plan $plan)
    {
        abort_if($plan->hospitals()->exists(), 422, 'Hospitals are on this plan. Move them to another plan or deactivate it.');
        $plan->delete();

        return response()->noContent();
    }

    /** Put a hospital on a plan: copies its modules, limits and price. */
    public function applyPlan(Request $request, Hospital $hospital)
    {
        $data = $request->validate([
            'plan_id' => ['required', 'integer', 'exists:plans,id'],
            'billing_price' => ['nullable', 'numeric', 'min:0'],
        ]);
        $plan = Plan::findOrFail($data['plan_id']);
        $hospital->update([
            'plan_id' => $plan->id,
            'modules' => $plan->modules ?? [],
            'max_doctors' => $plan->max_doctors, 'max_patients' => $plan->max_patients,
            'max_employees' => $plan->max_employees, 'max_users' => $plan->max_users,
            'billing_price' => $data['billing_price'] ?? $plan->price,
            'billing_months' => $plan->billing_months,
        ]);
        AuditLog::record('hospital.plan_applied', $hospital, ['plan' => $plan->name]);

        return $hospital->fresh('plan');
    }

    protected function planData(Request $request): array
    {
        $limit = ['nullable', 'integer', 'min:0'];

        return $request->validate([
            'name' => ['required', 'string', 'max:80'],
            'description' => ['nullable', 'string', 'max:1000'],
            'price' => ['required', 'numeric', 'min:0'],
            'billing_months' => ['required', 'integer', Rule::in([1, 3, 6, 12])],
            'modules' => ['present', 'array'],
            'modules.*' => [Rule::in(array_keys(config('hms.modules')))],
            'max_doctors' => $limit, 'max_patients' => $limit, 'max_employees' => $limit, 'max_users' => $limit,
            'is_active' => ['boolean'],
        ]);
    }

    // ---------- invoices ----------
    public function invoices(Request $request)
    {
        return PlatformInvoice::with('hospital:id,name,code')
            ->when($request->hospital_id, fn ($q, $id) => $q->where('hospital_id', $id))
            ->when($request->status === 'overdue', fn ($q) => $q->whereIn('status', ['unpaid', 'partial'])->whereDate('due_date', '<', today()))
            ->when($request->status === 'open', fn ($q) => $q->whereIn('status', ['unpaid', 'partial']))
            ->when(in_array($request->status, ['unpaid', 'partial', 'paid', 'cancelled'], true), fn ($q) => $q->where('status', $request->status))
            ->when($request->from, fn ($q, $d) => $q->whereDate('invoice_date', '>=', $d))
            ->when($request->to, fn ($q, $d) => $q->whereDate('invoice_date', '<=', $d))
            ->orderByDesc('invoice_date')->orderByDesc('id')->limit(500)->get();
    }

    public function showInvoice(PlatformInvoice $invoice)
    {
        return $invoice->load('hospital', 'plan:id,name', 'payments.creator:id,name', 'creator:id,name')->toArray()
            + ['settings' => PlatformSetting::values()];
    }

    /** Preview of the next renewal for the "new invoice" form. */
    public function quote(Hospital $hospital, Request $request)
    {
        [$from, $to, $months] = $this->billing->nextPeriod($hospital, $request->integer('months') ?: null);

        return [
            'period_from' => $from, 'period_to' => $to, 'months' => $months,
            'amount' => round($hospital->cyclePrice() * $months / max(1, $hospital->billing_months ?: 1), 2),
            'tax_percent' => (float) PlatformSetting::values()['tax_percent'],
        ];
    }

    public function storeInvoice(Request $request)
    {
        $data = $request->validate([
            'hospital_id' => ['required', 'integer', 'exists:hospitals,id'],
            'type' => ['required', Rule::in(['subscription', 'other'])],
            'months' => ['nullable', 'integer', 'min:1', 'max:36'],
            'period_from' => ['nullable', 'date'],
            'period_to' => ['nullable', 'date', 'after_or_equal:period_from'],
            'invoice_date' => ['nullable', 'date'],
            'due_date' => ['nullable', 'date'],
            'description' => ['nullable', 'string', 'max:255'],
            'amount' => ['nullable', 'numeric', 'min:0'],
            'discount' => ['nullable', 'numeric', 'min:0'],
            'tax_percent' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'notes' => ['nullable', 'string', 'max:1000'],
        ]);
        $invoice = $this->billing->createInvoice(Hospital::with('plan')->findOrFail($data['hospital_id']), $data, $request->user()->id);

        return response()->json($invoice, 201);
    }

    public function cancelInvoice(PlatformInvoice $invoice)
    {
        $this->billing->cancel($invoice);

        return $invoice->fresh();
    }

    public function pay(Request $request, PlatformInvoice $invoice)
    {
        $data = $request->validate([
            'amount' => ['required', 'numeric', 'min:0.01'],
            'payment_date' => ['nullable', 'date'],
            'payment_method' => ['required', Rule::in(config('hms.payment_methods'))],
            'reference_no' => ['nullable', 'string', 'max:100'],
            'notes' => ['nullable', 'string', 'max:255'],
        ]);
        $this->billing->recordPayment($invoice, $data, $request->user()->id);

        return $this->showInvoice($invoice->fresh());
    }

    public function destroyPayment(PlatformPayment $payment)
    {
        $invoice = $payment->invoice;
        $this->billing->deletePayment($payment);

        return $this->showInvoice($invoice->fresh());
    }

    public function generateDue(Request $request)
    {
        return ['created' => $this->billing->generateDue($request->user()->id)];
    }

    // ---------- settings ----------
    public function settings()
    {
        return PlatformSetting::values();
    }

    public function saveSettings(Request $request)
    {
        $data = $request->validate([
            'company_name' => ['required', 'string', 'max:150'],
            'address' => ['nullable', 'string', 'max:500'],
            'phone' => ['nullable', 'string', 'max:50'],
            'email' => ['nullable', 'email'],
            'tax_number' => ['nullable', 'string', 'max:50'],
            'bank_details' => ['nullable', 'string', 'max:1000'],
            'tax_percent' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'invoice_due_days' => ['nullable', 'integer', 'min:0', 'max:90'],
            'reminder_days' => ['nullable', 'integer', 'min:1', 'max:90'],
            'invoice_footer' => ['nullable', 'string', 'max:500'],
            // public website
            'whatsapp' => ['nullable', 'string', 'regex:/^[0-9+\-\s]{7,20}$/'],
            'site_tagline' => ['nullable', 'string', 'max:200'],
            'show_prices' => ['nullable', 'boolean'],
        ]);
        if (array_key_exists('show_prices', $data)) {
            $data['show_prices'] = $data['show_prices'] ? '1' : '0';
        }
        foreach ($data as $k => $v) {
            PlatformSetting::updateOrCreate(['key' => $k], ['value' => $v]);
        }

        return PlatformSetting::values();
    }
}
