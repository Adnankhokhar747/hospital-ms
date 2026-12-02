<?php

namespace App\Http\Controllers\Hospital;

use App\Http\Controllers\Controller;
use App\Models\PlatformInvoice;
use App\Models\PlatformSetting;
use App\Support\Tenant;
use Illuminate\Http\Request;

/** Hospital admin / accountant: own plan, limits, expiry and invoices from the platform (read-only). */
class SubscriptionController extends Controller
{
    public function show(Request $request)
    {
        $h = $request->user()->hospital->load('plan:id,name,description');
        $settings = PlatformSetting::values();

        return [
            'hospital' => collect($h->toArray())->only(['id', 'name', 'code', 'status', 'subscription_expires_at', 'subscription_started_at', 'billing_months', 'modules']),
            'plan' => $h->plan,
            'cycle_price' => $h->cyclePrice(),
            'days_left' => $h->daysLeft(),
            'usage' => $h->usage(),
            'invoices' => PlatformInvoice::with('payments')->where('hospital_id', $h->id)
                ->orderByDesc('invoice_date')->orderByDesc('id')->limit(100)->get(),
            'outstanding' => round((float) PlatformInvoice::where('hospital_id', $h->id)->whereIn('status', ['unpaid', 'partial'])
                ->get()->sum('balance'), 2),
            'pay_to' => collect($settings)->only(['company_name', 'address', 'phone', 'email', 'tax_number', 'bank_details', 'invoice_footer']),
        ];
    }

    public function invoice(Request $request, PlatformInvoice $invoice)
    {
        abort_unless($invoice->hospital_id === Tenant::id(), 404);

        return $invoice->load('hospital', 'plan:id,name', 'payments')->toArray() + ['settings' => PlatformSetting::values()];
    }
}
