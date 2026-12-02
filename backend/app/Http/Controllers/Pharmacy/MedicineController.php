<?php

namespace App\Http\Controllers\Pharmacy;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Medicine;
use App\Models\MedicineBatch;
use App\Models\StockMovement;
use App\Services\PharmacyService;
use Illuminate\Http\Request;

class MedicineController extends Controller
{
    /** Adds stock columns: stock (sellable), expired_stock, stock_value (at cost). */
    protected function withStock($query)
    {
        $today = today()->toDateString();

        return $query
            ->withSum(['batches as stock' => fn ($q) => $q->where(fn ($q) => $q->whereNull('expiry_date')->orWhere('expiry_date', '>', $today))], 'qty')
            ->withSum(['batches as expired_stock' => fn ($q) => $q->whereNotNull('expiry_date')->where('expiry_date', '<=', $today)], 'qty');
    }

    public function index(Request $request)
    {
        $rows = $this->withStock(Medicine::query())
            ->when($request->search, fn ($q, $s) => $q->where(fn ($q) => $q->where('name', 'like', "%{$s}%")
                ->orWhere('generic_name', 'like', "%{$s}%")->orWhere('barcode', $s)->orWhere('manufacturer', 'like', "%{$s}%")))
            ->when($request->boolean('active'), fn ($q) => $q->where('is_active', true))
            ->orderBy('name')
            ->limit(1000)
            ->get()
            ->map(fn ($m) => $m->setAttribute('stock', (int) $m->stock)->setAttribute('expired_stock', (int) $m->expired_stock));

        if ($request->boolean('low')) {
            $rows = $rows->filter(fn ($m) => $m->stock <= $m->reorder_level)->values();
        }

        return $rows;
    }

    /** POS lookup: barcode exact match first, then name/generic. Only active medicines with sellable stock info. */
    public function posSearch(Request $request, PharmacyService $ph)
    {
        $q = trim((string) $request->q);
        if ($q === '') {
            return [];
        }

        $meds = $this->withStock(Medicine::where('is_active', true))
            ->where(fn ($w) => $w->where('barcode', $q)->orWhere('name', 'like', "%{$q}%")->orWhere('generic_name', 'like', "%{$q}%"))
            ->orderByRaw('CASE WHEN barcode = ? THEN 0 ELSE 1 END', [$q])
            ->orderBy('name')
            ->limit(15)
            ->get();

        return $meds->map(function (Medicine $m) use ($ph) {
            $next = $ph->sellableBatches($m->id)->first();

            return [
                'id' => $m->id,
                'name' => $m->name,
                'strength' => $m->strength,
                'form' => $m->form,
                'generic_name' => $m->generic_name,
                'rack' => $m->rack,
                'stock' => (int) $m->stock,
                'price' => (float) ($next?->sale_price ?? $m->sale_price),
                'next_expiry' => $next?->expiry_date?->toDateString(),
            ];
        });
    }

    public function show(Medicine $medicine)
    {
        return $medicine->load(['batches' => fn ($q) => $q->where('qty', '!=', 0)->orderByRaw('expiry_date IS NULL')->orderBy('expiry_date')]);
    }

    public function store(Request $request)
    {
        $m = Medicine::create($this->validated($request));
        AuditLog::record('medicine.created', $m);

        return response()->json($m, 201);
    }

    public function update(Request $request, Medicine $medicine)
    {
        $medicine->update($this->validated($request));
        AuditLog::record('medicine.updated', $medicine, $medicine->getChanges());

        return $medicine;
    }

    public function destroy(Medicine $medicine)
    {
        if ($medicine->batches()->exists()) {
            $medicine->update(['is_active' => false]);

            return response()->json(['message' => 'Medicine has stock history, so it was deactivated instead of deleted.']);
        }
        $medicine->delete();

        return response()->noContent();
    }

    /** Stock card: every movement with running balance. */
    public function stockCard(Request $request, Medicine $medicine)
    {
        $request->validate(['from' => ['nullable', 'date'], 'to' => ['nullable', 'date']]);
        $from = $request->input('from', today()->subMonth()->toDateString());
        $to = $request->input('to', today()->toDateString());

        $opening = (int) StockMovement::where('medicine_id', $medicine->id)->where('movement_date', '<', $from)->sum('qty');
        $rows = StockMovement::with('batch:id,batch_no,expiry_date', 'creator:id,name')
            ->where('medicine_id', $medicine->id)
            ->whereBetween('movement_date', [$from, $to])
            ->orderBy('movement_date')->orderBy('id')
            ->get();

        $bal = $opening;
        $rows->each(function ($r) use (&$bal) {
            $bal += $r->qty;
            $r->balance = $bal;
        });

        return [
            'medicine' => $medicine,
            'from' => $from,
            'to' => $to,
            'opening' => $opening,
            'in' => (int) $rows->where('qty', '>', 0)->sum('qty'),
            'out' => (int) -$rows->where('qty', '<', 0)->sum('qty'),
            'closing' => $bal,
            'rows' => $rows,
        ];
    }

    public function adjust(Request $request, MedicineBatch $batch, PharmacyService $ph)
    {
        $data = $request->validate([
            'qty' => ['required', 'integer', 'not_in:0'],
            'reason' => ['required', 'string', 'max:255'],
        ]);

        return $ph->adjust($batch, (int) $data['qty'], $data['reason'], $request->user()->id);
    }

    protected function validated(Request $request): array
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:150'],
            'generic_name' => ['nullable', 'string', 'max:150'],
            'form' => ['nullable', 'string', 'max:50'],
            'strength' => ['nullable', 'string', 'max:50'],
            'manufacturer' => ['nullable', 'string', 'max:120'],
            'barcode' => ['nullable', 'string', 'max:64'],
            'rack' => ['nullable', 'string', 'max:30'],
            'pack_size' => ['nullable', 'integer', 'min:1'],
            'reorder_level' => ['nullable', 'integer', 'min:0'],
            'purchase_price' => ['nullable', 'numeric', 'min:0'],
            'sale_price' => ['nullable', 'numeric', 'min:0'],
            'is_active' => ['boolean'],
        ]);
        foreach (['pack_size' => 1, 'reorder_level' => 0, 'purchase_price' => 0, 'sale_price' => 0] as $k => $d) {
            $data[$k] ??= $d;
        }

        return $data;
    }
}
