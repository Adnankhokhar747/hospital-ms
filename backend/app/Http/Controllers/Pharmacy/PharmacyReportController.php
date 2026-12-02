<?php

namespace App\Http\Controllers\Pharmacy;

use App\Http\Controllers\Controller;
use App\Models\Medicine;
use App\Models\MedicineBatch;
use App\Models\PharmacyReturn;
use App\Models\PharmacySale;
use App\Models\PharmacySaleItem;
use App\Models\Purchase;
use App\Models\Supplier;
use App\Services\PharmacyService;
use Illuminate\Http\Request;

class PharmacyReportController extends Controller
{
    protected function range(Request $request): array
    {
        $request->validate(['from' => ['nullable', 'date'], 'to' => ['nullable', 'date', 'after_or_equal:from']]);

        return [$request->input('from', today()->toDateString()), $request->input('to', today()->toDateString())];
    }

    public function dashboard()
    {
        $today = today()->toDateString();
        $sales = PharmacySale::where('sale_date', $today);
        $returns = PharmacyReturn::where('return_date', $today);

        return [
            'sales_count' => (clone $sales)->count(),
            'sales' => round((float) (clone $sales)->sum('net_amount') - (float) (clone $returns)->sum('amount'), 2),
            'profit' => round((float) (clone $sales)->sum('net_amount') - (float) (clone $sales)->sum('cost_amount')
                - ((float) (clone $returns)->sum('amount') - (float) (clone $returns)->sum('cost_amount')), 2),
            'low_stock' => $this->lowStockCount(),
            'expiring_30' => MedicineBatch::where('qty', '>', 0)->whereNotNull('expiry_date')
                ->whereBetween('expiry_date', [$today, today()->addDays(30)->toDateString()])->count(),
            'expired' => MedicineBatch::where('qty', '>', 0)->whereNotNull('expiry_date')->where('expiry_date', '<=', $today)->count(),
        ];
    }

    protected function lowStockCount(): int
    {
        $today = today()->toDateString();

        return Medicine::where('is_active', true)
            ->withSum(['batches as stock' => fn ($q) => $q->where(fn ($q) => $q->whereNull('expiry_date')->orWhere('expiry_date', '>', $today))], 'qty')
            ->get(['id', 'reorder_level'])
            ->filter(fn ($m) => (int) $m->stock <= $m->reorder_level)
            ->count();
    }

    /** Sales, returns, cost & profit, by method / user, top medicines. */
    public function sales(Request $request)
    {
        [$from, $to] = $this->range($request);
        $sales = PharmacySale::with('creator:id,name')->whereBetween('sale_date', [$from, $to])->get();
        $returns = PharmacyReturn::whereBetween('return_date', [$from, $to])->get();

        $net = (float) $sales->sum('net_amount');
        $retAmt = (float) $returns->sum('amount');
        $cost = (float) $sales->sum('cost_amount') - (float) $returns->sum('cost_amount');

        $top = PharmacySaleItem::query()
            ->whereIn('pharmacy_sale_id', $sales->pluck('id'))
            ->selectRaw('medicine_id, medicine_name, SUM(qty - returned_qty) as qty, SUM((qty - returned_qty) * unit_price) as amount, SUM((qty - returned_qty) * (unit_price - unit_cost)) as margin')
            ->groupBy('medicine_id', 'medicine_name')
            ->orderByDesc('amount')->limit(50)->get();

        return [
            'from' => $from,
            'to' => $to,
            'bills' => $sales->count(),
            'gross' => round((float) $sales->sum('gross'), 2),
            'discount' => round((float) $sales->sum('discount'), 2),
            'net' => round($net, 2),
            'returns' => round($retAmt, 2),
            'net_sales' => round($net - $retAmt, 2),
            'cost' => round($cost, 2),
            'profit' => round($net - $retAmt - $cost, 2),
            'credit' => round((float) $sales->sum('net_amount') - (float) $sales->sum('paid_amount'), 2),
            'walk_in' => round((float) $sales->whereNull('patient_id')->sum('net_amount'), 2),
            'patients' => round((float) $sales->whereNotNull('patient_id')->sum('net_amount'), 2),
            'by_method' => $sales->groupBy('payment_method')->map(fn ($g) => round((float) $g->sum('paid_amount'), 2)),
            'by_user' => $sales->groupBy(fn ($s) => $s->creator?->name ?? 'Unknown')->map(fn ($g) => round((float) $g->sum('net_amount'), 2)),
            'top_medicines' => $top,
        ];
    }

    /** Current stock with value at cost and at sale price. */
    public function stock(Request $request)
    {
        $today = today()->toDateString();
        $batches = MedicineBatch::with('medicine:id,name,strength,form,reorder_level,rack,is_active')
            ->where('qty', '>', 0)->get();

        $rows = $batches->groupBy('medicine_id')->map(function ($g) use ($today) {
            $m = $g->first()->medicine;
            $sellable = $g->filter(fn ($b) => ! $b->expiry_date || $b->expiry_date->toDateString() > $today);

            return [
                'medicine' => $m,
                'stock' => (int) $sellable->sum('qty'),
                'expired' => (int) $g->sum('qty') - (int) $sellable->sum('qty'),
                'cost_value' => round($sellable->sum(fn ($b) => $b->qty * (float) $b->purchase_price), 2),
                'sale_value' => round($sellable->sum(fn ($b) => $b->qty * (float) $b->sale_price), 2),
                'batches' => $g->count(),
                'low' => $sellable->sum('qty') <= ($m->reorder_level ?? 0),
            ];
        })->sortBy(fn ($r) => $r['medicine']->name)->values();

        return [
            'rows' => $rows,
            'cost_value' => round($rows->sum('cost_value'), 2),
            'sale_value' => round($rows->sum('sale_value'), 2),
            'items' => $rows->count(),
        ];
    }

    /** Batches expiring within N days (and already expired) that still have stock. */
    public function expiry(Request $request)
    {
        $days = max(0, min(730, $request->integer('days', 90)));
        $limit = today()->addDays($days)->toDateString();

        return MedicineBatch::with('medicine:id,name,strength,form,rack')
            ->where('qty', '>', 0)->whereNotNull('expiry_date')->where('expiry_date', '<=', $limit)
            ->orderBy('expiry_date')->get()
            ->map(fn ($b) => $b->toArray() + [
                'expired' => $b->expiry_date->toDateString() <= today()->toDateString(),
                'days_left' => (int) today()->diffInDays($b->expiry_date, false),
                'cost_value' => round($b->qty * (float) $b->purchase_price, 2),
            ]);
    }

    public function purchases(Request $request)
    {
        [$from, $to] = $this->range($request);
        $purchases = Purchase::with('supplier:id,name')->whereBetween('purchase_date', [$from, $to])->get();

        return [
            'from' => $from,
            'to' => $to,
            'count' => $purchases->count(),
            'net' => round((float) $purchases->sum('net_amount'), 2),
            'by_supplier' => $purchases->groupBy('supplier_id')->map(fn ($g) => [
                'supplier' => $g->first()->supplier?->name,
                'bills' => $g->count(),
                'amount' => round((float) $g->sum('net_amount'), 2),
            ])->values(),
        ];
    }

    public function payables(PharmacyService $ph)
    {
        $rows = Supplier::orderBy('name')->get()->map(fn ($s) => ['supplier' => $s->only(['id', 'name', 'phone']), 'balance' => $ph->supplierBalance($s)])
            ->filter(fn ($r) => abs($r['balance']) > 0.009)->values();

        return ['rows' => $rows, 'total' => round($rows->sum('balance'), 2)];
    }
}
