<?php

namespace App\Http\Controllers\Pharmacy;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Purchase;
use App\Models\PurchaseReturn;
use App\Models\Supplier;
use App\Models\SupplierPayment;
use App\Services\PharmacyService;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Validation\Rule;

class SupplierController extends Controller
{
    public function __construct(protected PharmacyService $ph) {}

    public function index()
    {
        return Supplier::orderBy('name')->get()->map(fn (Supplier $s) => $s->toArray() + ['balance' => $this->ph->supplierBalance($s)]);
    }

    public function store(Request $request)
    {
        $s = Supplier::create($this->validated($request));
        AuditLog::record('supplier.created', $s);

        return response()->json($s, 201);
    }

    public function update(Request $request, Supplier $supplier)
    {
        $supplier->update($this->validated($request));

        return $supplier;
    }

    /** Supplier ledger with running balance (positive = we owe). */
    public function ledger(Request $request, Supplier $supplier)
    {
        $request->validate(['from' => ['nullable', 'date'], 'to' => ['nullable', 'date']]);
        $from = $request->input('from', today()->startOfMonth()->toDateString());
        $to = $request->input('to', today()->toDateString());
        $opening = $this->ph->supplierBalance($supplier, Carbon::parse($from)->subDay()->toDateString());

        $rows = collect()
            ->concat(Purchase::where('supplier_id', $supplier->id)->whereBetween('purchase_date', [$from, $to])->get()->map(fn ($p) => [
                'date' => $p->purchase_date->toDateString(), 'type' => 'purchase', 'ref' => $p->purchase_no, 'id' => $p->id,
                'description' => 'Purchase'.($p->invoice_no ? " (bill {$p->invoice_no})" : ''), 'credit' => (float) $p->net_amount, 'debit' => 0.0,
            ]))
            ->concat(SupplierPayment::where('supplier_id', $supplier->id)->whereBetween('payment_date', [$from, $to])->get()->map(fn ($p) => [
                'date' => $p->payment_date->toDateString(), 'type' => 'payment', 'ref' => $p->voucher_no, 'id' => $p->id,
                'description' => 'Payment '.$p->payment_method.($p->reference_no ? " · {$p->reference_no}" : '').($p->notes ? " — {$p->notes}" : ''),
                'credit' => 0.0, 'debit' => (float) $p->amount,
            ]))
            ->concat(PurchaseReturn::where('supplier_id', $supplier->id)->whereBetween('return_date', [$from, $to])->get()->map(fn ($r) => [
                'date' => $r->return_date->toDateString(), 'type' => 'return', 'ref' => $r->return_no, 'id' => $r->id,
                'description' => 'Goods returned'.($r->notes ? " — {$r->notes}" : ''), 'credit' => 0.0, 'debit' => (float) $r->amount,
            ]))
            ->sortBy([['date', 'asc'], ['type', 'desc']])->values();

        $bal = $opening;
        $rows = $rows->map(function ($r) use (&$bal) {
            $bal = round($bal + $r['credit'] - $r['debit'], 2);

            return $r + ['balance' => $bal];
        });

        return ['supplier' => $supplier, 'from' => $from, 'to' => $to, 'opening' => $opening, 'closing' => $bal, 'balance_now' => $this->ph->supplierBalance($supplier), 'rows' => $rows];
    }

    public function payments(Request $request)
    {
        return SupplierPayment::with('supplier:id,name', 'creator:id,name')
            ->whereBetween('payment_date', [$request->input('from', today()->startOfMonth()->toDateString()), $request->input('to', today()->toDateString())])
            ->when($request->supplier_id, fn ($q, $id) => $q->where('supplier_id', $id))
            ->orderByDesc('payment_date')->orderByDesc('id')->get();
    }

    public function pay(Request $request)
    {
        $data = $request->validate([
            'supplier_id' => ['required', 'integer'],
            'amount' => ['required', 'numeric', 'gt:0'],
            'payment_method' => ['required', Rule::in(config('hms.payment_methods'))],
            'reference_no' => ['nullable', 'string', 'max:100'],
            'payment_date' => ['nullable', 'date', 'before_or_equal:today'],
            'notes' => ['nullable', 'string', 'max:255'],
        ]);
        Supplier::findOrFail($data['supplier_id']);

        return response()->json($this->ph->supplierPayment($data, $request->user()->id)->load('supplier:id,name'), 201);
    }

    protected function validated(Request $request): array
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:150'],
            'contact_person' => ['nullable', 'string', 'max:120'],
            'phone' => ['nullable', 'string', 'max:30'],
            'address' => ['nullable', 'string', 'max:500'],
            'opening_balance' => ['nullable', 'numeric'],
            'is_active' => ['boolean'],
        ]);
        $data['opening_balance'] ??= 0;

        return $data;
    }
}
