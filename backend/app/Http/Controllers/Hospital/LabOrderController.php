<?php

namespace App\Http\Controllers\Hospital;

use App\Http\Controllers\Controller;
use App\Models\LabOrder;
use App\Models\LabOrderItem;
use App\Services\LabService;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class LabOrderController extends Controller
{
    public function __construct(protected LabService $lab) {}

    protected function canWorkBench(Request $request): bool
    {
        return in_array($request->user()->role, ['hospital_admin', 'lab'], true);
    }

    public function index(Request $request)
    {
        $request->validate(['from' => ['nullable', 'date'], 'to' => ['nullable', 'date']]);

        return LabOrder::with(['patient:id,mr_no,name,phone,gender,age', 'referredBy:id,name', 'items:id,lab_order_id,test_name,status'])
            ->when($request->patient_id, fn ($q, $id) => $q->where('patient_id', $id),
                fn ($q) => $q->whereBetween('order_date', [$request->input('from', today()->toDateString()), $request->input('to', today()->toDateString())]))
            ->when($request->status, fn ($q, $s) => $q->where('status', $s))
            ->when($request->search, fn ($q, $s) => $q->where(fn ($q) => $q->where('order_no', 'like', "%{$s}%")
                ->orWhereHas('patient', fn ($q) => $q->where('name', 'like', "%{$s}%")->orWhere('mr_no', 'like', "%{$s}%")->orWhere('phone', 'like', "%{$s}%"))))
            ->orderByDesc('id')
            ->limit(500)
            ->get();
    }

    public function show(LabOrder $order)
    {
        return $order->load([
            'patient', 'referredBy:id,name,specialization', 'creator:id,name',
            'items.results', 'items.test.parameters', 'items.resultedByUser:id,name', 'items.verifiedByUser:id,name',
        ]);
    }

    public function store(Request $request)
    {
        $data = $request->validate([
            'patient_id' => ['required', 'integer'],
            'test_ids' => ['required', 'array', 'min:1'],
            'test_ids.*' => ['integer'],
            'referred_by_id' => ['nullable', 'integer'],
            'visit_id' => ['nullable', 'integer'],
            'discount' => ['nullable', 'numeric', 'min:0'],
            'paid_amount' => ['nullable', 'numeric', 'min:0'],
            'payment_method' => ['nullable', Rule::in(config('hms.payment_methods'))],
            'reference_no' => ['nullable', 'string', 'max:100'],
            'bill_to_panel' => ['nullable', 'boolean'],
            'remarks' => ['nullable', 'string', 'max:500'],
        ]);
        if (! in_array($request->user()->role, ['hospital_admin', 'accountant'], true)) {
            abort_if(($data['discount'] ?? 0) > 0, 403, 'Only admin or accountant can give a discount.');
        }

        return response()->json($this->lab->book($data, $request->user()->id), 201);
    }

    public function payment(Request $request, LabOrder $order)
    {
        $data = $request->validate([
            'amount' => ['required', 'numeric', 'gt:0'],
            'payment_method' => ['required', Rule::in(config('hms.payment_methods'))],
            'reference_no' => ['nullable', 'string', 'max:100'],
        ]);

        return $this->lab->receivePayment($order, (float) $data['amount'], $data['payment_method'], $data['reference_no'] ?? null, $request->user()->id);
    }

    public function cancel(Request $request, LabOrder $order)
    {
        abort_unless(in_array($request->user()->role, ['hospital_admin', 'accountant', 'receptionist'], true), 403);
        $data = $request->validate(['reason' => ['nullable', 'string', 'max:255']]);

        return $this->lab->cancel($order, $request->user()->id, $data['reason'] ?? null);
    }

    public function collect(Request $request, LabOrder $order)
    {
        abort_unless($this->canWorkBench($request), 403);
        $data = $request->validate(['item_ids' => ['nullable', 'array'], 'item_ids.*' => ['integer']]);
        $this->lab->collect($order, $data['item_ids'] ?? $order->items()->pluck('id')->all(), $request->user()->id);

        return $this->show($order->refresh());
    }

    public function saveResults(Request $request, LabOrder $order, LabOrderItem $item)
    {
        abort_unless($this->canWorkBench($request), 403);
        abort_unless($item->lab_order_id === $order->id, 404);
        $data = $request->validate([
            'values' => ['present', 'array'],
            'values.*' => ['nullable', 'string', 'max:255'],
            'remarks' => ['nullable', 'string', 'max:2000'],
            'verify' => ['boolean'],
        ]);

        $item = $this->lab->saveResults($item, $data['values'], $data['remarks'] ?? null, $request->user()->id, $request->user()->role === 'hospital_admin');
        if ($request->boolean('verify')) {
            $this->lab->verify($item, $request->user()->id);
        }

        return $this->show($order->refresh());
    }

    public function verify(Request $request, LabOrder $order, LabOrderItem $item)
    {
        abort_unless($this->canWorkBench($request), 403);
        abort_unless($item->lab_order_id === $order->id, 404);
        $this->lab->verify($item, $request->user()->id);

        return $this->show($order->refresh());
    }
}
