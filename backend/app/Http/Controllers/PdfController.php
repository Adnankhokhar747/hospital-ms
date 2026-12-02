<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Finance\ExpenseController;
use App\Http\Controllers\Finance\FinanceController;
use App\Models\Payslip;
use App\Services\CashBook;
use App\Services\FinanceService;
use App\Support\Tenant;
use Barryvdh\DomPDF\Facade\Pdf;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;

/** Server-generated PDF versions of the main reports (download / email / archive). */
class PdfController extends Controller
{
    protected function render(string $view, string $file, array $data, string $orientation = 'portrait')
    {
        return Pdf::loadView("pdf.{$view}", $data + ['hospital' => Tenant::get()])
            ->setOption(['isFontSubsettingEnabled' => true, 'isRemoteEnabled' => false])
            ->setPaper('a4', $orientation)
            ->download($file.'.pdf');
    }

    protected function period(string $from, string $to): string
    {
        $f = Carbon::parse($from)->format('d M Y');
        $t = Carbon::parse($to)->format('d M Y');

        return $f === $t ? $f : "{$f} to {$t}";
    }

    public function profitLoss(Request $request, FinanceService $finance)
    {
        [$from, $to] = FinanceController::range($request);

        return $this->render('profit-loss', "profit-loss-{$from}-{$to}", [
            'title' => 'PROFIT & LOSS', 'subtitle' => $this->period($from, $to), 'pl' => $finance->profitLoss($from, $to),
        ]);
    }

    public function dailyCash(Request $request, CashBook $book)
    {
        [$from, $to] = FinanceController::range($request, 'day');

        return $this->render('cash', "cash-{$from}-{$to}", [
            'title' => 'CASH REPORT', 'subtitle' => $this->period($from, $to), 'c' => $book->summary($from, $to),
        ], 'landscape');
    }

    public function expenses(Request $request, ExpenseController $controller)
    {
        $d = $controller->index($request);

        return $this->render('expenses', "expenses-{$d['from']}-{$d['to']}", [
            'title' => 'EXPENSES', 'subtitle' => $this->period($d['from'], $d['to']), 'd' => $d,
        ], 'landscape');
    }

    public function payslip(Payslip $slip)
    {
        $slip->load('employee.department');

        return $this->render('payslip', "salary-slip-{$slip->slip_no}", [
            'title' => 'SALARY SLIP', 'subtitle' => Carbon::parse($slip->month.'-01')->format('F Y').' · '.$slip->slip_no, 'slip' => $slip,
        ]);
    }
}
