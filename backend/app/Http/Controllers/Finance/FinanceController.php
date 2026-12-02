<?php

namespace App\Http\Controllers\Finance;

use App\Http\Controllers\Controller;
use App\Services\CashBook;
use App\Services\FinanceService;
use Illuminate\Http\Request;

class FinanceController extends Controller
{
    public function __construct(protected FinanceService $finance) {}

    public static function range(Request $request, string $default = 'month'): array
    {
        $request->validate(['from' => ['nullable', 'date'], 'to' => ['nullable', 'date', 'after_or_equal:from']]);

        return [
            $request->input('from', $default === 'month' ? today()->startOfMonth()->toDateString() : today()->toDateString()),
            $request->input('to', today()->toDateString()),
        ];
    }

    public function profitLoss(Request $request)
    {
        [$from, $to] = self::range($request);

        return $this->finance->profitLoss($from, $to);
    }

    public function trend(Request $request)
    {
        return $this->finance->trend(max(1, min(24, $request->integer('months', 6))));
    }

    /** Cash basis: what came in and went out (same numbers as the daily cash report). */
    public function cashFlow(Request $request, CashBook $book)
    {
        [$from, $to] = self::range($request);
        $s = $book->summary($from, $to);

        return [
            'from' => $from, 'to' => $to,
            'in' => ['collections' => $s['net']],
            'out' => [
                'doctor_payouts' => $s['doctor_payouts'],
                'supplier_payments' => $s['supplier_payments'],
                'salaries' => $s['salaries'],
                'advances' => $s['advances'],
                'expenses' => $s['expenses'],
                'asset_purchases' => $s['asset_purchases'],
            ],
            'net_cash_flow' => round($s['net'] - $s['doctor_payouts'] - $s['supplier_payments'] - $s['salaries'] - $s['advances'] - $s['expenses'] - $s['asset_purchases'], 2),
            'cash_in_hand' => $s['cash_in_hand'],
            'by_method' => $s['by_method'],
        ];
    }
}
