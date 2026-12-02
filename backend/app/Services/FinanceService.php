<?php

namespace App\Services;

use App\Models\Asset;
use App\Models\DoctorPayout;
use App\Models\Expense;
use App\Models\ExpenseCategory;
use App\Models\LabOrder;
use App\Models\LedgerEntry;
use App\Models\Payslip;
use App\Models\PharmacyReturn;
use App\Models\PharmacySale;
use App\Models\Visit;
use App\Support\DocNumber;
use Illuminate\Support\Carbon;
use Illuminate\Validation\ValidationException;

/**
 * Profit & loss (accrual basis):
 *  income   = OPD + IPD + lab (charges - discounts - cancellations) + medicine sales (net of returns) - panel deductions
 *  direct   = doctor shares / referral commission earned (+ bonus - deductions) + cost of medicines sold
 *  expenses = salaries (payroll months inside the period, earned amount) + hospital expenses by category
 * Stock purchases are not an expense here; medicines become cost only when sold.
 */
class FinanceService
{
    public function importDefaultCategories(): void
    {
        if (! ExpenseCategory::exists()) {
            foreach (config('hms.default_expense_categories') as $name) {
                ExpenseCategory::create(['name' => $name]);
            }
        }
    }

    public function addExpense(array $data, int $userId): Expense
    {
        if (($data['payment_method'] ?? 'cash') !== 'cash' && empty($data['reference_no'])) {
            throw ValidationException::withMessages(['reference_no' => 'Reference / transaction # is required for non-cash payments.']);
        }

        return DocNumber::retry(fn () => Expense::create($data + [
            'voucher_no' => DocNumber::next(Expense::class, 'voucher_no', 'EXP', 4),
            'created_by' => $userId,
        ]));
    }

    protected function ledgerRevenue(string $module, string $from, string $to): float
    {
        $rows = LedgerEntry::where('module', $module)->whereBetween('entry_date', [$from, $to])
            ->whereIn('entry_type', ['charge', 'discount', 'cancel'])
            ->selectRaw('entry_type, SUM(debit) as d, SUM(credit) as c')->groupBy('entry_type')->get()->keyBy('entry_type');

        return round((float) ($rows['charge']->d ?? 0) - (float) ($rows['discount']->c ?? 0) - (float) ($rows['cancel']->c ?? 0), 2);
    }

    /** Months (YYYY-MM) whose payroll belongs to the period: month start inside [from, to]. */
    protected function payrollMonths(string $from, string $to): array
    {
        $months = [];
        $m = Carbon::parse($from)->startOfMonth();
        if ($m->toDateString() < $from) {
            $m->addMonth();
        }
        for (; $m->toDateString() <= $to; $m->addMonth()) {
            $months[] = $m->format('Y-m');
        }

        return $months;
    }

    public function profitLoss(string $from, string $to): array
    {
        // income
        $opd = $this->ledgerRevenue('opd', $from, $to);
        $lab = $this->ledgerRevenue('laboratory', $from, $to);
        $ipd = $this->ledgerRevenue('ipd', $from, $to);
        // amounts panels refused to pay reduce income
        $panelDeductions = round((float) \App\Models\PanelLedger::where('entry_type', 'writeoff')->whereBetween('entry_date', [$from, $to])->sum('credit'), 2);
        $sales = PharmacySale::whereBetween('sale_date', [$from, $to]);
        $returns = PharmacyReturn::whereBetween('return_date', [$from, $to]);
        $pharmacy = round((float) (clone $sales)->sum('net_amount') - (float) (clone $returns)->sum('amount'), 2);
        $income = round($opd + $lab + $pharmacy + $ipd - $panelDeductions, 2);

        // direct costs
        $opdShare = (float) Visit::where('status', '!=', 'cancelled')->whereBetween('visit_date', [$from, $to])->sum('doctor_share');
        $refShare = (float) Visit::where('status', '!=', 'cancelled')->whereBetween('visit_date', [$from, $to])->sum('referral_share');
        $labShare = (float) LabOrder::where('status', '!=', 'cancelled')->whereBetween('order_date', [$from, $to])->sum('referral_share');
        $adj = DoctorPayout::whereIn('type', ['bonus', 'deduction'])->whereBetween('payout_date', [$from, $to])
            ->get()->sum(fn ($p) => $p->type === 'bonus' ? (float) $p->amount : -(float) $p->amount);
        $doctorCost = round($opdShare + $refShare + $labShare + $adj, 2);
        $cogs = round((float) (clone $sales)->sum('cost_amount') - (float) (clone $returns)->sum('cost_amount'), 2);
        $direct = round($doctorCost + $cogs, 2);
        $grossProfit = round($income - $direct, 2);

        // operating expenses
        $months = $this->payrollMonths($from, $to);
        $slips = $months ? Payslip::whereIn('month', $months)->whereHas('run', fn ($q) => $q->where('status', 'finalized'))->get() : collect();
        $salaries = round($slips->sum(fn ($s) => (float) $s->gross - (float) $s->attendance_deduction - (float) $s->late_deduction), 2);
        $byCategory = Expense::with('category:id,name')->whereBetween('expense_date', [$from, $to])->get()
            ->groupBy(fn ($e) => $e->category?->name ?? 'Other')
            ->map(fn ($g) => round((float) $g->sum('amount'), 2))->sortDesc();
        $otherExpenses = round($byCategory->sum(), 2);
        // fixed assets wear out: straight-line depreciation of the months in the period
        $depreciation = round(Asset::whereDate('purchase_date', '<=', $to)->get()->sum(fn ($a) => $a->depreciationBetween($from, $to)), 2);
        $operating = round($salaries + $otherExpenses + $depreciation, 2);
        $net = round($grossProfit - $operating, 2);

        return [
            'from' => $from,
            'to' => $to,
            'income' => ['opd' => $opd, 'ipd' => $ipd, 'laboratory' => $lab, 'pharmacy' => $pharmacy, 'panel_deductions' => -$panelDeductions, 'total' => $income],
            'direct_costs' => [
                'doctor_opd_share' => round($opdShare, 2),
                'referral_commission' => round($refShare + $labShare, 2),
                'doctor_bonus_less_deductions' => round($adj, 2),
                'medicine_cost' => $cogs,
                'total' => $direct,
            ],
            'gross_profit' => $grossProfit,
            'operating_expenses' => [
                'salaries' => $salaries,
                'payroll_months' => $slips->pluck('month')->unique()->sort()->values()->all(),
                'by_category' => $byCategory,
                'depreciation' => $depreciation,
                'total' => $operating,
            ],
            'net_profit' => $net,
            // margin is meaningless when income is tiny compared with costs
            'margin' => $income > 0 && abs($net / $income) <= 10 ? round($net / $income * 100, 1) : null,
        ];
    }

    /** Income, costs and net profit for each of the last N months (including the current one). */
    public function trend(int $months = 6): array
    {
        $out = [];
        for ($i = $months - 1; $i >= 0; $i--) {
            $start = today()->startOfMonth()->subMonthsNoOverflow($i);
            $end = $start->copy()->endOfMonth();
            $pl = $this->profitLoss($start->toDateString(), $end->toDateString());
            $out[] = [
                'month' => $start->format('Y-m'),
                'income' => $pl['income']['total'],
                'costs' => round($pl['direct_costs']['total'] + $pl['operating_expenses']['total'], 2),
                'net' => $pl['net_profit'],
            ];
        }

        return $out;
    }
}
