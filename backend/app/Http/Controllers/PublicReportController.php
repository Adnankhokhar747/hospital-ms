<?php

namespace App\Http\Controllers;

use App\Models\Hospital;
use App\Models\LabOrder;

/**
 * Online lab report opened from the QR code on the receipt / report. No login: the long random token in the
 * link is the key. Only verified results are shown, and only what is on the printed report.
 */
class PublicReportController extends Controller
{
    public function lab(string $token)
    {
        abort_unless(strlen($token) >= 24, 404);
        // no tenant is set for a guest, so the hospital scope does not apply; the token identifies the order
        $order = LabOrder::with(['items' => fn ($q) => $q->orderBy('id'), 'items.results', 'items.test:id,notes', 'items.verifiedByUser:id,name',
            'patient:id,mr_no,name,age,gender', 'referredBy:id,name'])
            ->where('public_token', $token)->where('status', '!=', 'cancelled')->firstOrFail();
        $h = Hospital::findOrFail($order->hospital_id);
        abort_unless($h->status === 'active', 404);

        $verified = $order->items->where('status', 'verified');

        return [
            'hospital' => ['name' => $h->name, 'address' => $h->address, 'phone' => $h->phone],
            'order' => [
                'order_no' => $order->order_no,
                'order_date' => $order->order_date->toDateString(),
                'patient' => $order->patient?->only(['mr_no', 'name', 'age', 'gender']),
                'referred_by' => $order->referredBy?->name,
            ],
            'items' => $verified->map(fn ($i) => [
                'test_name' => $i->test_name,
                'category' => $i->category,
                'sample_type' => $i->sample_type,
                'remarks' => $i->remarks,
                'notes' => $i->test?->notes,
                'verified_by' => $i->verifiedByUser?->name,
                'verified_at' => $i->verified_at?->format('Y-m-d H:i'),
                'results' => $i->results->map(fn ($r) => $r->only(['parameter_name', 'value', 'unit', 'normal_range', 'flag']))->values(),
            ])->values(),
            'pending' => $order->items->where('status', '!=', 'verified')->pluck('test_name')->values(),
        ];
    }
}
