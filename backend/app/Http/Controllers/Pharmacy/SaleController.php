<?php

namespace App\Http\Controllers\Pharmacy;

use App\Http\Controllers\Controller;
use App\Models\PharmacyReturn;
use App\Models\PharmacySale;
use App\Services\PharmacyService;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class SaleController extends Controller
{
    public function __construct(protected PharmacyService $ph) {}

    public function index(Request $request)
    {
        $request->validate(['from' => ['nullable', 'date'], 'to' => ['nullable', 'date']]);

        return PharmacySale::with('patient:id,mr_no,name', 'creator:id,name')->withCount('items')
            ->when($request->patient_id, fn ($q, $id) => $q->where('patient_id', $id),
                fn ($q) => $q->whereBetween('sale_date', [$request->input('from', today()->toDateString()), $request->input('to', today()->toDateString())]))
            ->when($request->search, fn ($q, $s) => $q->where(fn ($q) => $q->where('sale_no', 'like', "%{$s}%")
                ->orWhere('customer_name', 'like', "%{$s}%")->orWhere('customer_phone', 'like', "%{$s}%")))
            ->orderByDesc('id')->limit(500)->get();
    }

    public function show(PharmacySale $sale)
    {
        return $sale->load('items', 'patient:id,mr_no,name,phone', 'doctor:id,name', 'creator:id,name', 'returns.items', 'returns.creator:id,name');
    }

    public function store(Request $request)
    {
        $data = $request->validate([
            'patient_id' => ['nullable', 'integer'],
            'customer_name' => ['nullable', 'string', 'max:120'],
            'customer_phone' => ['nullable', 'string', 'max:30'],
            'doctor_id' => ['nullable', 'integer'],
            'discount' => ['nullable', 'numeric', 'min:0'],
            'paid_amount' => ['nullable', 'numeric', 'min:0'],
            'payment_method' => ['nullable', Rule::in(config('hms.payment_methods'))],
            'reference_no' => ['nullable', 'string', 'max:100'],
            'bill_to_panel' => ['nullable', 'boolean'],
            'prescription_id' => ['nullable', 'integer'],
            'items' => ['required', 'array', 'min:1'],
            'items.*.medicine_id' => ['required', 'integer'],
            'items.*.qty' => ['required', 'integer', 'min:1'],
        ]);

        return response()->json($this->ph->sell($data, $request->user()->id), 201);
    }

    public function storeReturn(Request $request, PharmacySale $sale)
    {
        $data = $request->validate([
            'reason' => ['nullable', 'string', 'max:255'],
            'items' => ['required', 'array', 'min:1'],
            'items.*.sale_item_id' => ['required', 'integer'],
            'items.*.qty' => ['required', 'integer', 'min:0'],
        ]);
        $ret = $this->ph->saleReturn($sale, $data['items'], $data['reason'] ?? null, $request->user()->id);

        return response()->json(['return' => $ret, 'sale' => $this->show($sale->refresh())], 201);
    }

    public function returns(Request $request)
    {
        return PharmacyReturn::with('sale:id,sale_no,customer_name,patient_id', 'creator:id,name')
            ->whereBetween('return_date', [$request->input('from', today()->toDateString()), $request->input('to', today()->toDateString())])
            ->orderByDesc('id')->get();
    }
}
