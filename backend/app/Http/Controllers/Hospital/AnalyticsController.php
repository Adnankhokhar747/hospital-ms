<?php

namespace App\Http\Controllers\Hospital;

use App\Http\Controllers\Controller;
use App\Models\LabOrderItem;
use App\Models\LedgerEntry;
use App\Models\PharmacyReturn;
use App\Models\PharmacySale;
use App\Models\PharmacySaleItem;
use App\Models\Visit;
use App\Services\CashBook;
use App\Support\Tenant;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;

/** Dashboard charts for hospital admin / accountant: income trend, patient flow, top doctors / medicines / tests. */
class AnalyticsController extends Controller
{
    public function __invoke(Request $request)
    {
        $data = $request->validate(['months' => ['nullable', 'integer', 'min:3', 'max:12'], 'from' => ['nullable', 'date'], 'to' => ['nullable', 'date']]);
        $months = (int) ($data['months'] ?? 6);
        $start = today()->startOfMonth()->subMonths($months - 1);
        $from = $data['from'] ?? today()->startOfMonth()->toDateString();
        $to = $data['to'] ?? today()->toDateString();
        $modules = Tenant::get()->modules ?? [];

        // ---- monthly income by department (accrual: charges - discounts - cancellations)
        $keys = collect(range(0, $months - 1))->map(fn ($i) => $start->copy()->addMonths($i)->format('Y-m'));
        $income = $keys->mapWithKeys(fn ($k) => [$k => ['month' => $k, 'opd' => 0.0, 'laboratory' => 0.0, 'pharmacy' => 0.0, 'ipd' => 0.0]])->all();
        LedgerEntry::whereIn('module', ['opd', 'laboratory', 'ipd'])->where('entry_date', '>=', $start->toDateString())
            ->whereIn('entry_type', ['charge', 'discount', 'cancel'])
            ->selectRaw('entry_date, module, SUM(debit) as d, SUM(credit) as c')->groupBy('entry_date', 'module')->get()
            ->each(function ($r) use (&$income) {
                $k = Carbon::parse($r->entry_date)->format('Y-m');
                if (isset($income[$k])) {
                    $income[$k][$r->module] += (float) $r->d - (float) $r->c;
                }
            });
        PharmacySale::where('sale_date', '>=', $start->toDateString())->selectRaw('sale_date, SUM(net_amount) as amt')->groupBy('sale_date')->get()
            ->each(function ($r) use (&$income) {
                $k = Carbon::parse($r->sale_date)->format('Y-m');
                if (isset($income[$k])) {
                    $income[$k]['pharmacy'] += (float) $r->amt;
                }
            });
        PharmacyReturn::where('return_date', '>=', $start->toDateString())->selectRaw('return_date, SUM(amount) as amt')->groupBy('return_date')->get()
            ->each(function ($r) use (&$income) {
                $k = Carbon::parse($r->return_date)->format('Y-m');
                if (isset($income[$k])) {
                    $income[$k]['pharmacy'] -= (float) $r->amt;
                }
            });
        $income = collect($income)->map(fn ($m) => array_map(fn ($v) => is_float($v) ? round($v, 2) : $v, $m) + [
            'total' => round($m['opd'] + $m['laboratory'] + $m['pharmacy'] + $m['ipd'], 2),
        ])->values();

        // ---- last 30 days: patients (tokens) and cash collected
        $days = collect(range(29, 0))->map(fn ($i) => today()->subDays($i)->toDateString());
        $tokens = Visit::where('visit_date', '>=', $days->first())->where('status', '!=', 'cancelled')
            ->selectRaw('visit_date, COUNT(*) as n')->groupBy('visit_date')->pluck('n', 'visit_date')
            ->mapWithKeys(fn ($n, $d) => [Carbon::parse($d)->toDateString() => (int) $n]);
        $cash = app(CashBook::class)->collections($days->first(), $days->last())->groupBy('date')
            ->map(fn ($g) => round((float) $g->sum('in') - (float) $g->sum('out'), 2));
        $daily = $days->map(fn ($d) => ['date' => $d, 'tokens' => $tokens[$d] ?? 0, 'cash' => $cash[$d] ?? 0]);

        // ---- top lists for the chosen period
        $topDoctors = Visit::with('doctor:id,name,specialization')->whereBetween('visit_date', [$from, $to])->where('status', '!=', 'cancelled')
            ->selectRaw('doctor_id, COUNT(*) as tokens, SUM(net_amount) as revenue')->groupBy('doctor_id')
            ->orderByDesc('tokens')->limit(8)->get()
            ->map(fn ($r) => ['name' => $r->doctor?->name ?? '—', 'specialization' => $r->doctor?->specialization, 'tokens' => (int) $r->tokens, 'revenue' => round((float) $r->revenue, 2)]);

        $topMedicines = in_array('pharmacy', $modules, true)
            ? PharmacySaleItem::whereHas('sale', fn ($q) => $q->whereBetween('sale_date', [$from, $to]))
                ->selectRaw('medicine_id, MAX(medicine_name) as name, SUM(qty - returned_qty) as qty, SUM(line_total) as amount')
                ->groupBy('medicine_id')->orderByDesc('qty')->limit(8)->get()
                ->map(fn ($r) => ['name' => $r->name, 'qty' => (int) $r->qty, 'amount' => round((float) $r->amount, 2)])
            : [];

        $topTests = in_array('laboratory', $modules, true)
            ? LabOrderItem::whereHas('order', fn ($q) => $q->whereBetween('order_date', [$from, $to])->where('status', '!=', 'cancelled'))
                ->selectRaw('lab_test_id, MAX(test_name) as name, COUNT(*) as n, SUM(price) as amount')
                ->groupBy('lab_test_id')->orderByDesc('n')->limit(8)->get()
                ->map(fn ($r) => ['name' => $r->name, 'count' => (int) $r->n, 'amount' => round((float) $r->amount, 2)])
            : [];

        $visits = Visit::whereBetween('visit_date', [$from, $to])->where('status', '!=', 'cancelled');

        return [
            'from' => $from,
            'to' => $to,
            'income' => $income,
            'daily' => $daily,
            'top_doctors' => $topDoctors,
            'top_medicines' => $topMedicines,
            'top_tests' => $topTests,
            'visit_mix' => [
                'new' => (clone $visits)->where('visit_type', 'new')->count(),
                'followup' => (clone $visits)->where('visit_type', 'followup')->count(),
            ],
        ];
    }
}
