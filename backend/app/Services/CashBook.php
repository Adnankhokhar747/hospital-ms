<?php

namespace App\Services;

use App\Models\Asset;
use App\Models\DoctorPayout;
use App\Models\EmployeeAdvance;
use App\Models\Expense;
use App\Models\LedgerEntry;
use App\Models\PanelLedger;
use App\Models\Payslip;
use App\Models\PharmacyReturn;
use App\Models\PharmacySale;
use App\Models\SupplierPayment;
use Illuminate\Support\Collection;

/**
 * Money actually received and paid out in a date range (cash basis), used by the
 * daily cash report, the profit & loss cash-flow section and the PDF reports.
 */
class CashBook
{
    /**
     * Every rupee received or refunded: patient ledger payments/refunds (OPD, lab, pharmacy on account)
     * + walk-in pharmacy sales and their refunds (no patient ledger for walk-ins).
     */
    public function collections(string $from, string $to): Collection
    {
        $ledger = LedgerEntry::with('creator:id,name', 'patient:id,mr_no,name')
            ->whereBetween('entry_date', [$from, $to])
            ->whereIn('entry_type', ['payment', 'refund'])
            ->get()
            ->map(fn ($e) => [
                'key' => "l{$e->id}", 'date' => $e->entry_date->toDateString(), 'module' => $e->module,
                'patient' => $e->patient, 'party' => $e->patient?->name, 'description' => $e->description,
                'method' => $e->payment_method ?: 'cash', 'reference_no' => $e->reference_no,
                'in' => (float) $e->credit, 'out' => (float) $e->debit, 'user' => $e->creator?->name ?? 'Unknown',
            ]);

        $walkInSales = PharmacySale::with('creator:id,name')->whereNull('patient_id')
            ->whereBetween('sale_date', [$from, $to])->where('paid_amount', '>', 0)->get()
            ->map(fn ($s) => [
                'key' => "s{$s->id}", 'date' => $s->sale_date->toDateString(), 'module' => 'pharmacy',
                'patient' => null, 'party' => $s->customer_name ?: 'Walk-in', 'description' => "Medicines {$s->sale_no} (walk-in)",
                'method' => $s->payment_method, 'reference_no' => $s->reference_no,
                'in' => (float) $s->paid_amount, 'out' => 0.0, 'user' => $s->creator?->name ?? 'Unknown',
            ]);

        $walkInReturns = PharmacyReturn::with('creator:id,name', 'sale:id,sale_no,customer_name,patient_id')
            ->whereBetween('return_date', [$from, $to])->where('refund_amount', '>', 0)
            ->whereHas('sale', fn ($q) => $q->whereNull('patient_id'))->get()
            ->map(fn ($r) => [
                'key' => "r{$r->id}", 'date' => $r->return_date->toDateString(), 'module' => 'pharmacy',
                'patient' => null, 'party' => $r->sale->customer_name ?: 'Walk-in', 'description' => "Return {$r->return_no} of {$r->sale->sale_no}",
                'method' => $r->refund_method, 'reference_no' => null,
                'in' => 0.0, 'out' => (float) $r->refund_amount, 'user' => $r->creator?->name ?? 'Unknown',
            ]);

        // money received from panel companies / insurance
        $panel = PanelLedger::with('panel:id,name', 'creator:id,name')->where('entry_type', 'payment')
            ->whereBetween('entry_date', [$from, $to])->get()
            ->map(fn ($p) => [
                'key' => "p{$p->id}", 'date' => $p->entry_date->toDateString(), 'module' => 'panel',
                'patient' => null, 'party' => $p->panel?->name, 'description' => $p->description,
                'method' => $p->payment_method ?: 'cash', 'reference_no' => $p->reference_no,
                'in' => (float) $p->credit, 'out' => 0.0, 'user' => $p->creator?->name ?? 'Unknown',
            ]);

        return $ledger->concat($walkInSales)->concat($walkInReturns)->concat($panel)->sortBy([['date', 'asc'], ['key', 'asc']])->values();
    }

    public function cashFor(string $from, string $to, ?Collection $entries = null): array
    {
        $entries ??= $this->collections($from, $to);
        $received = (float) $entries->sum('in');
        $refunded = (float) $entries->sum('out');

        return ['received' => round($received, 2), 'refunded' => round($refunded, 2), 'net' => round($received - $refunded, 2)];
    }

    /** Full cash book: collections in, every kind of payment out, and cash left in the drawer. */
    public function summary(string $from, string $to): array
    {
        $entries = $this->collections($from, $to);
        $sum = fn ($rows) => round((float) $rows->sum('in') - (float) $rows->sum('out'), 2);
        $total = fn ($rows, $col) => round((float) $rows->sum($col), 2);
        $cash = fn ($rows, $col) => round((float) $rows->where('payment_method', 'cash')->sum($col), 2);

        $payouts = DoctorPayout::with('doctor:id,name', 'creator:id,name')
            ->where('type', 'payout')->whereBetween('payout_date', [$from, $to])
            ->orderBy('payout_date')->orderBy('id')->get();
        $supplierPayments = SupplierPayment::with('supplier:id,name', 'creator:id,name')
            ->whereBetween('payment_date', [$from, $to])->orderBy('payment_date')->orderBy('id')->get();
        $salaries = Payslip::with('employee:id,emp_code,name')->where('status', 'paid')->whereBetween('paid_date', [$from, $to])->get();
        $advances = EmployeeAdvance::with('employee:id,emp_code,name')->whereBetween('advance_date', [$from, $to])->get();
        $expenses = Expense::with('category:id,name', 'creator:id,name')->whereBetween('expense_date', [$from, $to])
            ->orderBy('expense_date')->orderBy('id')->get();

        // fixed assets bought with cash / bank (null payment method = donated or opening balance)
        $assetBuys = Asset::with('category:id,name')->whereNotNull('payment_method')->whereBetween('purchase_date', [$from, $to])->get();

        $cashCollected = $sum($entries->where('method', 'cash'));
        $cashOut = $cash($payouts, 'amount') + $cash($supplierPayments, 'amount') + $cash($salaries, 'net')
            + $cash($advances, 'amount') + $cash($expenses, 'amount') + $cash($assetBuys, 'purchase_cost');

        return $this->cashFor($from, $to, $entries) + [
            'doctor_payouts' => $total($payouts, 'amount'),
            'doctor_payouts_cash' => $cash($payouts, 'amount'),
            'supplier_payments' => $total($supplierPayments, 'amount'),
            'supplier_payments_cash' => $cash($supplierPayments, 'amount'),
            'salaries' => $total($salaries, 'net'),
            'salaries_cash' => $cash($salaries, 'net'),
            'advances' => $total($advances, 'amount'),
            'advances_cash' => $cash($advances, 'amount'),
            'expenses' => $total($expenses, 'amount'),
            'expenses_cash' => $cash($expenses, 'amount'),
            'asset_purchases' => $total($assetBuys, 'purchase_cost'),
            'asset_purchases_cash' => $cash($assetBuys, 'purchase_cost'),
            'cash_received' => $cashCollected,
            'cash_paid_out' => round($cashOut, 2),
            'cash_in_hand' => round($cashCollected - $cashOut, 2),
            'payouts' => $payouts,
            'supplier_payment_rows' => $supplierPayments,
            'expense_rows' => $expenses,
            'from' => $from,
            'to' => $to,
            'by_method' => $entries->groupBy('method')->map($sum),
            'by_user' => $entries->groupBy('user')->map($sum),
            'by_module' => $entries->groupBy('module')->map($sum),
            'entries' => $entries->values(),
        ];
    }
}
