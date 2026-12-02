<?php

namespace App\Services;

use App\Models\AuditLog;
use App\Models\Hospital;
use App\Models\PlatformInvoice;
use App\Models\PlatformPayment;
use App\Models\PlatformSetting;
use App\Support\DocNumber;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Platform billing: subscription invoices to hospitals.
 * Paying an invoice in full extends the hospital's subscription to the invoice's period end.
 */
class BillingService
{
    /** Next subscription period for a hospital: starts the day after the current expiry (or today if already lapsed). */
    public function nextPeriod(Hospital $h, ?int $months = null): array
    {
        $months = max(1, $months ?? $h->billing_months ?? 1);
        $from = $h->subscription_expires_at && $h->subscription_expires_at->gte(today()->subDay())
            ? $h->subscription_expires_at->copy()->addDay()
            : today();

        return [$from->toDateString(), $from->copy()->addMonthsNoOverflow($months)->subDay()->toDateString(), $months];
    }

    public function createInvoice(Hospital $h, array $data, ?int $userId): PlatformInvoice
    {
        $settings = PlatformSetting::values();
        $isSubscription = ($data['type'] ?? 'subscription') === 'subscription';
        [$from, $to, $months] = $isSubscription ? $this->nextPeriod($h, $data['months'] ?? null) : [null, null, null];
        $from = $data['period_from'] ?? $from;
        $to = $data['period_to'] ?? $to;

        if ($isSubscription && $from && PlatformInvoice::where('hospital_id', $h->id)->where('status', '!=', 'cancelled')->where('period_from', $from)->exists()) {
            throw ValidationException::withMessages(['period_from' => "An invoice for the period starting {$from} already exists."]);
        }

        $amount = round((float) ($data['amount'] ?? ($h->cyclePrice() * (($months ?? 1) / max(1, $h->billing_months ?: 1)))), 2);
        $discount = round((float) ($data['discount'] ?? 0), 2);
        if ($amount <= 0) {
            throw ValidationException::withMessages(['amount' => 'Amount must be more than zero. Set a plan or billing price for this hospital first.']);
        }
        if ($discount > $amount) {
            throw ValidationException::withMessages(['discount' => 'Discount cannot be more than the amount.']);
        }
        $taxPercent = round((float) ($data['tax_percent'] ?? $settings['tax_percent'] ?? 0), 2);
        $tax = round(($amount - $discount) * $taxPercent / 100, 2);
        $invoiceDate = $data['invoice_date'] ?? today()->toDateString();
        $due = $data['due_date'] ?? Carbon::parse($invoiceDate)->addDays((int) ($settings['invoice_due_days'] ?? 7))->toDateString();

        $description = $data['description'] ?? ($isSubscription
            ? 'Subscription'.($h->plan ? " — {$h->plan->name} plan" : '')." ({$from} to {$to})"
            : 'Charges');

        return DocNumber::retry(function () use ($h, $data, $from, $to, $amount, $discount, $taxPercent, $tax, $invoiceDate, $due, $description, $userId) {
            $invoice = PlatformInvoice::create([
                'invoice_no' => DocNumber::next(PlatformInvoice::class, 'invoice_no', 'INV', 4),
                'hospital_id' => $h->id,
                'plan_id' => $h->plan_id,
                'invoice_date' => $invoiceDate,
                'due_date' => $due,
                'period_from' => $from,
                'period_to' => $to,
                'description' => $description,
                'amount' => $amount,
                'discount' => $discount,
                'tax_percent' => $taxPercent,
                'tax_amount' => $tax,
                'total' => round($amount - $discount + $tax, 2),
                'notes' => $data['notes'] ?? null,
                'created_by' => $userId,
            ]);
            AuditLog::record('invoice.created', $h, ['invoice' => $invoice->invoice_no, 'total' => $invoice->total]);

            return $invoice;
        });
    }

    public function recordPayment(PlatformInvoice $invoice, array $data, int $userId): PlatformPayment
    {
        if ($invoice->status === 'cancelled') {
            throw ValidationException::withMessages(['amount' => 'This invoice is cancelled.']);
        }
        $amount = round((float) $data['amount'], 2);
        if ($amount <= 0 || $amount > $invoice->balance + 0.001) {
            throw ValidationException::withMessages(['amount' => 'Amount must be between 1 and the balance (Rs '.number_format($invoice->balance, 2).').']);
        }
        if (($data['payment_method'] ?? 'bank') !== 'cash' && empty($data['reference_no'])) {
            throw ValidationException::withMessages(['reference_no' => 'Reference / transaction # is required for non-cash payments.']);
        }

        return DB::transaction(function () use ($invoice, $data, $amount, $userId) {
            $payment = DocNumber::retry(fn () => PlatformPayment::create([
                'receipt_no' => DocNumber::next(PlatformPayment::class, 'receipt_no', 'RCP', 4),
                'platform_invoice_id' => $invoice->id,
                'hospital_id' => $invoice->hospital_id,
                'payment_date' => $data['payment_date'] ?? today()->toDateString(),
                'amount' => $amount,
                'payment_method' => $data['payment_method'] ?? 'bank',
                'reference_no' => $data['reference_no'] ?? null,
                'notes' => $data['notes'] ?? null,
                'created_by' => $userId,
            ]));
            $this->refresh($invoice);
            AuditLog::record('invoice.payment', $invoice->hospital, ['invoice' => $invoice->invoice_no, 'amount' => $amount]);

            return $payment;
        });
    }

    public function deletePayment(PlatformPayment $payment): void
    {
        DB::transaction(function () use ($payment) {
            $invoice = $payment->invoice;
            $payment->delete();
            $this->refresh($invoice);
        });
    }

    public function cancel(PlatformInvoice $invoice): void
    {
        if ((float) $invoice->paid_amount > 0) {
            throw ValidationException::withMessages(['invoice' => 'Remove the payments first; a paid invoice cannot be cancelled.']);
        }
        $invoice->update(['status' => 'cancelled']);
        AuditLog::record('invoice.cancelled', $invoice->hospital, ['invoice' => $invoice->invoice_no]);
    }

    /** Recalculate paid amount + status; extend (or roll back) the subscription when the invoice becomes (un)paid. */
    public function refresh(PlatformInvoice $invoice): void
    {
        $paid = round((float) $invoice->payments()->sum('amount'), 2);
        $status = $paid <= 0 ? 'unpaid' : ($paid + 0.001 >= (float) $invoice->total ? 'paid' : 'partial');
        $invoice->update(['paid_amount' => $paid, 'status' => $status]);

        $h = $invoice->hospital;
        if ($status === 'paid' && ! $invoice->applied_at && $invoice->period_to) {
            if (! $h->subscription_expires_at || $h->subscription_expires_at->lt($invoice->period_to)) {
                $h->subscription_expires_at = $invoice->period_to;
            }
            $h->subscription_started_at ??= $invoice->period_from;
            $h->save();
            $invoice->update(['applied_at' => now()]);
            AuditLog::record('subscription.extended', $h, ['until' => $invoice->period_to->toDateString(), 'invoice' => $invoice->invoice_no]);
        } elseif ($status !== 'paid' && $invoice->applied_at) {
            // payment removed: give back the extension if nothing later has moved the expiry on
            if ($h->subscription_expires_at && $invoice->period_to && $h->subscription_expires_at->equalTo($invoice->period_to)) {
                $h->update(['subscription_expires_at' => $invoice->period_from?->copy()->subDay()]);
            }
            $invoice->update(['applied_at' => null]);
        }
    }

    /** Creates renewal invoices for hospitals whose subscription ends within the reminder window. Returns invoices made. */
    public function generateDue(?int $userId = null): array
    {
        $days = (int) (PlatformSetting::values()['reminder_days'] ?? 15);
        $made = [];
        Hospital::with('plan')->where('status', 'active')->whereNotNull('subscription_expires_at')
            ->whereDate('subscription_expires_at', '<=', today()->addDays($days))
            ->get()
            ->each(function (Hospital $h) use (&$made, $userId) {
                if ($h->cyclePrice() <= 0) {
                    return;
                }
                [$from] = $this->nextPeriod($h);
                $exists = PlatformInvoice::where('hospital_id', $h->id)->where('status', '!=', 'cancelled')
                    ->where('period_from', $from)->exists();
                if (! $exists) {
                    $made[] = $this->createInvoice($h, [], $userId)->invoice_no;
                }
            });

        return $made;
    }
}
