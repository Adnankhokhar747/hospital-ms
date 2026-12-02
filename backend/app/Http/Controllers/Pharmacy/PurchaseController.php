<?php

namespace App\Http\Controllers\Pharmacy;

use App\Http\Controllers\Controller;
use App\Models\Purchase;
use App\Models\PurchaseReturn;
use App\Services\PharmacyService;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class PurchaseController extends Controller
{
    public function __construct(protected PharmacyService $ph) {}

    protected function range(Request $request): array
    {
        $request->validate(['from' => ['nullable', 'date'], 'to' => ['nullable', 'date']]);

        return [$request->input('from', today()->startOfMonth()->toDateString()), $request->input('to', today()->toDateString())];
    }

    public function index(Request $request)
    {
        [$from, $to] = $this->range($request);

        return Purchase::with('supplier:id,name', 'creator:id,name')->withCount('items')
            ->whereBetween('purchase_date', [$from, $to])
            ->when($request->supplier_id, fn ($q, $id) => $q->where('supplier_id', $id))
            ->orderByDesc('purchase_date')->orderByDesc('id')->get();
    }

    public function show(Purchase $purchase)
    {
        return $purchase->load('supplier', 'creator:id,name', 'items.medicine:id,name,strength,form');
    }

    public function store(Request $request)
    {
        $data = $request->validate([
            'supplier_id' => ['required', 'integer'],
            'invoice_no' => ['nullable', 'string', 'max:60'],
            'purchase_date' => ['nullable', 'date', 'before_or_equal:today'],
            'discount' => ['nullable', 'numeric', 'min:0'],
            'notes' => ['nullable', 'string', 'max:500'],
            'paid_amount' => ['nullable', 'numeric', 'min:0'],
            'payment_method' => ['nullable', Rule::in(config('hms.payment_methods'))],
            'reference_no' => ['nullable', 'string', 'max:100'],
            'items' => ['required', 'array', 'min:1'],
            'items.*.medicine_id' => ['required', 'integer'],
            'items.*.batch_no' => ['required', 'string', 'max:60'],
            'items.*.expiry_date' => ['nullable', 'date'],
            'items.*.qty' => ['required', 'integer', 'min:1'],
            'items.*.bonus_qty' => ['nullable', 'integer', 'min:0'],
            'items.*.purchase_price' => ['required', 'numeric', 'min:0'],
            'items.*.sale_price' => ['required', 'numeric', 'min:0'],
        ]);

        return response()->json($this->ph->purchase($data, $request->user()->id), 201);
    }

    public function returns(Request $request)
    {
        [$from, $to] = $this->range($request);

        return PurchaseReturn::with('supplier:id,name', 'creator:id,name', 'items.medicine:id,name', 'items.batch:id,batch_no,expiry_date')
            ->whereBetween('return_date', [$from, $to])
            ->orderByDesc('id')->get();
    }

    public function storeReturn(Request $request)
    {
        $data = $request->validate([
            'supplier_id' => ['required', 'integer'],
            'notes' => ['nullable', 'string', 'max:500'],
            'items' => ['required', 'array', 'min:1'],
            'items.*.batch_id' => ['required', 'integer'],
            'items.*.qty' => ['required', 'integer', 'min:1'],
        ]);

        return response()->json($this->ph->purchaseReturn($data, $request->user()->id), 201);
    }
}
