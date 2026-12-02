<?php

namespace App\Services;

use App\Models\AuditLog;
use App\Models\Doctor;
use App\Models\LabOrder;
use App\Models\LabOrderItem;
use App\Models\LabTest;
use App\Models\LedgerEntry;
use App\Models\Patient;
use App\Support\LabCatalog;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class LabService
{
    public function nextOrderNo(): string
    {
        $prefix = 'LAB-'.now()->format('ym').'-';
        $last = LabOrder::where('order_no', 'like', $prefix.'%')->orderByDesc('order_no')->value('order_no');
        $n = $last ? ((int) substr($last, strlen($prefix))) + 1 : 1;

        return $prefix.str_pad((string) $n, 5, '0', STR_PAD_LEFT);
    }

    /** $data: patient_id, test_ids[], referred_by_id?, visit_id?, discount?, paid_amount?, payment_method?, reference_no?, remarks? */
    public function book(array $data, int $userId): LabOrder
    {
        $patient = Patient::findOrFail($data['patient_id']);
        $tests = LabTest::where('is_active', true)->whereIn('id', array_unique($data['test_ids']))->get();
        if ($tests->count() !== count(array_unique($data['test_ids']))) {
            throw ValidationException::withMessages(['test_ids' => 'One or more tests are not available.']);
        }
        $referrer = ! empty($data['referred_by_id']) ? Doctor::findOrFail($data['referred_by_id']) : null;

        $gross = round((float) $tests->sum('price'), 2);
        $panel = ! empty($data['bill_to_panel']) ? app(PanelService::class)->panelFor($patient) : null;
        $discount = $panel && empty($data['discount']) ? round($gross * (float) $panel->discount_percent / 100, 2) : (float) ($data['discount'] ?? 0);
        $discount = round(min($discount, $gross), 2);
        $net = round($gross - $discount, 2);
        $paid = round(min((float) ($data['paid_amount'] ?? ($panel ? 0 : $net)), $net), 2);
        $method = $data['payment_method'] ?? 'cash';
        if ($paid > 0 && $method !== 'cash' && empty($data['reference_no'])) {
            throw ValidationException::withMessages(['reference_no' => 'Reference / transaction # is required for non-cash payments.']);
        }

        for ($attempt = 1; ; $attempt++) {
            try {
                return DB::transaction(function () use ($patient, $tests, $referrer, $gross, $discount, $net, $paid, $method, $panel, $data, $userId) {
                    $order = LabOrder::create([
                        'order_no' => $this->nextOrderNo(),
                        'patient_id' => $patient->id,
                        'referred_by_id' => $referrer?->id,
                        'visit_id' => $data['visit_id'] ?? null,
                        'order_date' => today()->toDateString(),
                        'gross' => $gross,
                        'discount' => $discount,
                        'net_amount' => $net,
                        'paid_amount' => $paid,
                        'referral_share' => $referrer
                            ? Doctor::calcShare($referrer->lab_share_type, (float) $referrer->lab_share_value, $net)
                            : 0,
                        'status' => 'pending',
                        'remarks' => $data['remarks'] ?? null,
                        'created_by' => $userId,
                        'panel_id' => $panel?->id,
                    ]);

                    foreach ($tests as $test) {
                        $order->items()->create([
                            'lab_test_id' => $test->id,
                            'test_name' => $test->name,
                            'category' => $test->category,
                            'sample_type' => $test->sample_type,
                            'price' => $test->price,
                        ]);
                    }

                    $names = $tests->pluck('name')->implode(', ');
                    $this->ledger($order, 'charge', "Lab {$order->order_no}: {$names}", debit: $gross, userId: $userId);
                    if ($discount > 0) {
                        $this->ledger($order, 'discount', 'Lab discount', credit: $discount, userId: $userId);
                    }
                    if ($paid > 0) {
                        $this->ledger($order, 'payment', 'Lab payment received', credit: $paid, userId: $userId,
                            method: $method, reference: $data['reference_no'] ?? null);
                    }

                    if ($panel) {
                        app(PanelService::class)->bill($panel, $patient, $order, 'laboratory', $net - $paid, "Lab {$order->order_no}: {$names}", $userId);
                    }

                    AuditLog::record('lab_order.created', $order, ['net' => $net, 'discount' => $discount, 'tests' => $tests->pluck('id')]);

                    return $order->load('items', 'patient', 'referredBy', 'creator:id,name', 'panel:id,name');
                });
            } catch (QueryException $e) {
                if ($attempt >= 3 || ! str_contains(strtolower($e->getMessage()), 'unique')) {
                    throw $e;
                }
            }
        }
    }

    public function receivePayment(LabOrder $order, float $amount, string $method, ?string $reference, int $userId): LabOrder
    {
        $due = round((float) $order->net_amount - (float) $order->paid_amount, 2);
        abort_if($order->status === 'cancelled', 422, 'Order is cancelled.');
        abort_if($amount > $due + 0.009, 422, "Amount is more than the due (Rs {$due}).");
        abort_if($method !== 'cash' && ! $reference, 422, 'Reference / transaction # is required for non-cash payments.');

        return DB::transaction(function () use ($order, $amount, $method, $reference, $userId) {
            $order->increment('paid_amount', $amount);
            $this->ledger($order, 'payment', "Lab {$order->order_no} due received", credit: $amount, userId: $userId, method: $method, reference: $reference);
            AuditLog::record('lab_order.payment', $order, ['amount' => $amount]);

            return $order->refresh();
        });
    }

    public function cancel(LabOrder $order, int $userId, ?string $reason): LabOrder
    {
        abort_if($order->status === 'cancelled', 422, 'Already cancelled.');
        abort_if($order->items()->where('status', 'verified')->exists(), 422, 'Order has verified reports and cannot be cancelled.');

        return DB::transaction(function () use ($order, $userId, $reason) {
            $order->update(['status' => 'cancelled']);
            $this->ledger($order, 'cancel', "Lab {$order->order_no} cancelled".($reason ? ": {$reason}" : ''), credit: (float) $order->net_amount, userId: $userId);
            app(PanelService::class)->reverse($order, $userId);
            if ((float) $order->paid_amount > 0) {
                $this->ledger($order, 'refund', 'Lab payment refunded', debit: (float) $order->paid_amount, userId: $userId, method: 'cash');
            }
            AuditLog::record('lab_order.cancelled', $order, ['reason' => $reason]);

            return $order;
        });
    }

    public function collect(LabOrder $order, array $itemIds, int $userId): void
    {
        abort_if($order->status === 'cancelled', 422, 'Order is cancelled.');
        $order->items()->whereIn('id', $itemIds)->where('status', 'pending')
            ->update(['status' => 'collected', 'collected_at' => now(), 'collected_by' => $userId]);
        $order->refreshStatus();
    }

    /** $values: [parameter_id => value]. Re-entering a verified result is admin-only and un-verifies it. */
    public function saveResults(LabOrderItem $item, array $values, ?string $remarks, int $userId, bool $isAdmin): LabOrderItem
    {
        $order = $item->order;
        abort_if($order->status === 'cancelled', 422, 'Order is cancelled.');
        abort_if($item->status === 'verified' && ! $isAdmin, 403, 'Report is verified. Only the hospital admin can change it.');

        $gender = $order->patient->gender;
        $params = $item->test?->parameters ?? collect();

        return DB::transaction(function () use ($item, $values, $remarks, $userId, $gender, $params, $order) {
            $item->results()->delete();
            foreach ($params as $p) {
                $value = isset($values[$p->id]) ? trim((string) $values[$p->id]) : null;
                $item->results()->create([
                    'lab_test_parameter_id' => $p->id,
                    'parameter_name' => $p->name,
                    'unit' => $p->unit,
                    'normal_range' => $p->rangeText($gender),
                    'value' => $value === '' ? null : $value,
                    'flag' => $p->flagFor($value, $gender),
                    'sort_order' => $p->sort_order,
                ]);
            }

            $wasVerified = $item->status === 'verified';
            $item->update([
                'status' => 'resulted',
                'remarks' => $remarks,
                'resulted_at' => now(),
                'resulted_by' => $userId,
                'collected_at' => $item->collected_at ?? now(),
                'collected_by' => $item->collected_by ?? $userId,
                'verified_at' => null,
                'verified_by' => null,
            ]);
            $order->refreshStatus();
            AuditLog::record($wasVerified ? 'lab_result.amended' : 'lab_result.entered', $item);

            return $item->load('results');
        });
    }

    public function verify(LabOrderItem $item, int $userId): LabOrderItem
    {
        abort_unless($item->status === 'resulted', 422, 'Enter the result before verifying.');
        $item->update(['status' => 'verified', 'verified_at' => now(), 'verified_by' => $userId]);
        $item->order->refreshStatus();
        AuditLog::record('lab_result.verified', $item);

        return $item;
    }

    /** Copy the starter catalog into the current hospital (skips codes it already has). */
    public function importDefaults(): int
    {
        $existing = LabTest::pluck('code')->filter()->map(fn ($c) => strtoupper($c))->all();
        $count = 0;

        DB::transaction(function () use ($existing, &$count) {
            foreach (LabCatalog::defaults() as $def) {
                if (in_array(strtoupper($def['code']), $existing, true)) {
                    continue;
                }
                $test = LabTest::create(collect($def)->except('params')->all());
                foreach ($def['params'] as $i => $p) {
                    $test->parameters()->create([
                        'name' => $p['name'], 'unit' => $p['unit'], 'result_type' => $p['type'],
                        'min_value' => $p['min'], 'max_value' => $p['max'], 'female_min' => $p['fmin'], 'female_max' => $p['fmax'],
                        'normal_text' => $p['text'], 'options' => $p['options'], 'sort_order' => $i,
                    ]);
                }
                $count++;
            }
        });

        return $count;
    }

    protected function ledger(LabOrder $order, string $type, string $description, float $debit = 0, float $credit = 0,
        ?int $userId = null, ?string $method = null, ?string $reference = null): LedgerEntry
    {
        return LedgerEntry::create([
            'patient_id' => $order->patient_id,
            'entry_date' => today()->toDateString(),
            'entry_type' => $type,
            'module' => 'laboratory',
            'source_type' => LabOrder::class,
            'source_id' => $order->id,
            'description' => $description,
            'debit' => $debit,
            'credit' => $credit,
            'payment_method' => $method,
            'reference_no' => $reference,
            'created_by' => $userId,
        ]);
    }
}
