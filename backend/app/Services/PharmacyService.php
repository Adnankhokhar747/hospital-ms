<?php

namespace App\Services;

use App\Models\AuditLog;
use App\Models\LedgerEntry;
use App\Models\Medicine;
use App\Models\MedicineBatch;
use App\Models\Patient;
use App\Models\PharmacyReturn;
use App\Models\PharmacySale;
use App\Models\Purchase;
use App\Models\PurchaseReturn;
use App\Models\StockMovement;
use App\Models\Supplier;
use App\Models\SupplierPayment;
use App\Support\DocNumber;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class PharmacyService
{
    /* ------------------------------------------------------------------ purchases */

    /**
     * $data: supplier_id, invoice_no?, purchase_date?, discount?, notes?, paid_amount?, payment_method?, reference_no?,
     *        items[]: medicine_id, batch_no, expiry_date?, qty, bonus_qty?, purchase_price, sale_price
     */
    public function purchase(array $data, int $userId): Purchase
    {
        $supplier = Supplier::findOrFail($data['supplier_id']);
        $medicines = Medicine::whereIn('id', collect($data['items'])->pluck('medicine_id'))->get()->keyBy('id');

        return DocNumber::retry(fn () => DB::transaction(function () use ($data, $userId, $supplier, $medicines) {
            $date = $data['purchase_date'] ?? today()->toDateString();
            $gross = round(collect($data['items'])->sum(fn ($i) => $i['qty'] * $i['purchase_price']), 2);
            $discount = round(min((float) ($data['discount'] ?? 0), $gross), 2);

            $purchase = Purchase::create([
                'purchase_no' => DocNumber::next(Purchase::class, 'purchase_no', 'PUR'),
                'supplier_id' => $supplier->id,
                'invoice_no' => $data['invoice_no'] ?? null,
                'purchase_date' => $date,
                'gross' => $gross,
                'discount' => $discount,
                'net_amount' => round($gross - $discount, 2),
                'notes' => $data['notes'] ?? null,
                'created_by' => $userId,
            ]);

            // bill discount is spread over the units so the batch cost (and profit) is real
            $factor = $gross > 0 ? ($gross - $discount) / $gross : 1;

            foreach ($data['items'] as $row) {
                $medicine = $medicines[$row['medicine_id']] ?? abort(422, 'Medicine not found.');
                $units = (int) $row['qty'] + (int) ($row['bonus_qty'] ?? 0);
                $lineTotal = round($row['qty'] * $row['purchase_price'], 2);
                $unitCost = $units > 0 ? round($lineTotal * $factor / $units, 4) : 0;

                $batch = MedicineBatch::where('medicine_id', $medicine->id)
                    ->where('batch_no', $row['batch_no'])
                    ->where('expiry_date', $row['expiry_date'] ?? null)
                    ->lockForUpdate()->first();

                if ($batch) {
                    // weighted average cost when the same batch is bought again
                    $newQty = $batch->qty + $units;
                    $avg = $newQty > 0 ? (($batch->qty * (float) $batch->purchase_price) + ($units * $unitCost)) / $newQty : $unitCost;
                    $batch->update(['qty' => $newQty, 'purchase_price' => round($avg, 2), 'sale_price' => $row['sale_price']]);
                } else {
                    $batch = MedicineBatch::create([
                        'medicine_id' => $medicine->id,
                        'batch_no' => $row['batch_no'],
                        'expiry_date' => $row['expiry_date'] ?? null,
                        'purchase_price' => round($unitCost, 2),
                        'sale_price' => $row['sale_price'],
                        'qty' => $units,
                    ]);
                }

                $purchase->items()->create([
                    'medicine_id' => $medicine->id,
                    'batch_id' => $batch->id,
                    'batch_no' => $row['batch_no'],
                    'expiry_date' => $row['expiry_date'] ?? null,
                    'qty' => $row['qty'],
                    'bonus_qty' => $row['bonus_qty'] ?? 0,
                    'purchase_price' => $row['purchase_price'],
                    'sale_price' => $row['sale_price'],
                    'line_total' => $lineTotal,
                ]);

                $medicine->update(['purchase_price' => round($unitCost, 2), 'sale_price' => $row['sale_price']]);
                $this->move($batch, 'purchase', $units, $purchase->purchase_no, $purchase, $userId, $date);
            }

            if (($paid = (float) ($data['paid_amount'] ?? 0)) > 0) {
                $this->supplierPayment([
                    'supplier_id' => $supplier->id, 'amount' => min($paid, (float) $purchase->net_amount),
                    'payment_method' => $data['payment_method'] ?? 'cash', 'reference_no' => $data['reference_no'] ?? null,
                    'payment_date' => $date, 'notes' => "Against {$purchase->purchase_no}",
                ], $userId);
            }

            AuditLog::record('purchase.created', $purchase, ['net' => $purchase->net_amount]);

            return $purchase->load('items.medicine:id,name', 'supplier');
        }));
    }

    public function supplierPayment(array $data, int $userId): SupplierPayment
    {
        if (($data['payment_method'] ?? 'cash') !== 'cash' && empty($data['reference_no'])) {
            throw ValidationException::withMessages(['reference_no' => 'Reference / cheque # is required for non-cash payments.']);
        }

        return DocNumber::retry(fn () => DB::transaction(function () use ($data, $userId) {
            $p = SupplierPayment::create([
                'supplier_id' => $data['supplier_id'],
                'voucher_no' => DocNumber::next(SupplierPayment::class, 'voucher_no', 'SP', 4),
                'payment_date' => $data['payment_date'] ?? today()->toDateString(),
                'amount' => $data['amount'],
                'payment_method' => $data['payment_method'] ?? 'cash',
                'reference_no' => $data['reference_no'] ?? null,
                'notes' => $data['notes'] ?? null,
                'created_by' => $userId,
            ]);
            AuditLog::record('supplier.payment', $p, ['amount' => $p->amount]);

            return $p;
        }));
    }

    /** items[]: batch_id, qty. Goods go back to the supplier at batch cost. */
    public function purchaseReturn(array $data, int $userId): PurchaseReturn
    {
        $supplier = Supplier::findOrFail($data['supplier_id']);

        return DocNumber::retry(fn () => DB::transaction(function () use ($data, $userId, $supplier) {
            $ret = PurchaseReturn::create([
                'return_no' => DocNumber::next(PurchaseReturn::class, 'return_no', 'PRT'),
                'supplier_id' => $supplier->id,
                'return_date' => today()->toDateString(),
                'notes' => $data['notes'] ?? null,
                'created_by' => $userId,
            ]);

            $total = 0;
            foreach ($data['items'] as $row) {
                $batch = MedicineBatch::lockForUpdate()->findOrFail($row['batch_id']);
                if ($row['qty'] > $batch->qty) {
                    throw ValidationException::withMessages(['items' => "Only {$batch->qty} units of batch {$batch->batch_no} in stock."]);
                }
                $line = round($row['qty'] * (float) $batch->purchase_price, 2);
                $ret->items()->create([
                    'medicine_id' => $batch->medicine_id, 'batch_id' => $batch->id, 'qty' => $row['qty'],
                    'unit_price' => $batch->purchase_price, 'line_total' => $line,
                ]);
                $batch->decrement('qty', $row['qty']);
                $this->move($batch, 'purchase_return', -$row['qty'], $ret->return_no, $ret, $userId);
                $total += $line;
            }
            $ret->update(['amount' => round($total, 2)]);
            AuditLog::record('purchase_return.created', $ret, ['amount' => $total]);

            return $ret->load('items.medicine:id,name', 'items.batch:id,batch_no,expiry_date', 'supplier');
        }));
    }

    /** Supplier ledger: opening + purchases − payments − returns. Positive = we owe the supplier. */
    public function supplierBalance(Supplier $supplier, ?string $upTo = null): float
    {
        $until = fn ($q, $col) => $upTo ? $q->where($col, '<=', $upTo) : $q;

        return round((float) $supplier->opening_balance
            + (float) $until($supplier->purchases(), 'purchase_date')->sum('net_amount')
            - (float) $until($supplier->payments(), 'payment_date')->sum('amount')
            - (float) $until(PurchaseReturn::where('supplier_id', $supplier->id), 'return_date')->sum('amount'), 2);
    }

    /* ------------------------------------------------------------------ sales */

    /** Sellable batches of a medicine, earliest expiry first (FEFO). Expired batches are never sold. */
    public function sellableBatches(int $medicineId, bool $lock = false)
    {
        return MedicineBatch::where('medicine_id', $medicineId)
            ->where('qty', '>', 0)
            ->where(fn ($q) => $q->whereNull('expiry_date')->orWhere('expiry_date', '>', today()->toDateString()))
            ->orderByRaw('expiry_date IS NULL')->orderBy('expiry_date')->orderBy('id')
            ->when($lock, fn ($q) => $q->lockForUpdate())
            ->get();
    }

    /**
     * $data: patient_id?, customer_name?, customer_phone?, doctor_id?, discount?, paid_amount?, payment_method?, reference_no?,
     *        items[]: medicine_id, qty
     */
    public function sell(array $data, int $userId): PharmacySale
    {
        $patient = ! empty($data['patient_id']) ? Patient::findOrFail($data['patient_id']) : null;
        $panel = $patient && ! empty($data['bill_to_panel']) ? app(PanelService::class)->panelFor($patient) : null;
        $prescription = ! empty($data['prescription_id']) ? \App\Models\Prescription::findOrFail($data['prescription_id']) : null;
        $medicines = Medicine::whereIn('id', collect($data['items'])->pluck('medicine_id'))->get()->keyBy('id');

        return DocNumber::retry(fn () => DB::transaction(function () use ($data, $userId, $patient, $panel, $prescription, $medicines) {
            // allocate each requested quantity over batches, FEFO
            $lines = [];
            foreach (collect($data['items'])->groupBy('medicine_id') as $medicineId => $rows) {
                $medicine = $medicines[$medicineId] ?? abort(422, 'Medicine not found.');
                $need = (int) $rows->sum('qty');
                foreach ($this->sellableBatches($medicine->id, true) as $batch) {
                    if ($need <= 0) {
                        break;
                    }
                    $take = min($need, $batch->qty);
                    $lines[] = [$medicine, $batch, $take];
                    $need -= $take;
                }
                if ($need > 0) {
                    $have = (int) $rows->sum('qty') - $need;
                    throw ValidationException::withMessages(['items' => "{$medicine->name}: only {$have} units in stock (non-expired)."]);
                }
            }

            $gross = round(collect($lines)->sum(fn ($l) => $l[2] * (float) $l[1]->sale_price), 2);
            $discount = $panel && empty($data['discount']) ? round($gross * (float) $panel->discount_percent / 100, 2) : (float) ($data['discount'] ?? 0);
            $discount = round(min($discount, $gross), 2);
            $net = round($gross - $discount, 2);
            $paid = $patient ? round(min((float) ($data['paid_amount'] ?? ($panel ? 0 : $net)), $net), 2) : $net; // walk-in pays in full
            $method = $data['payment_method'] ?? 'cash';
            if ($paid > 0 && $method !== 'cash' && empty($data['reference_no'])) {
                throw ValidationException::withMessages(['reference_no' => 'Reference / transaction # is required for non-cash payments.']);
            }

            $sale = PharmacySale::create([
                'sale_no' => DocNumber::next(PharmacySale::class, 'sale_no', 'PH'),
                'patient_id' => $patient?->id,
                'customer_name' => $patient ? $patient->name : ($data['customer_name'] ?? null),
                'customer_phone' => $patient ? $patient->phone : ($data['customer_phone'] ?? null),
                'doctor_id' => $data['doctor_id'] ?? $prescription?->doctor_id,
                'panel_id' => $panel?->id,
                'sale_date' => today()->toDateString(),
                'gross' => $gross,
                'discount' => $discount,
                'net_amount' => $net,
                'paid_amount' => $paid,
                'cost_amount' => round(collect($lines)->sum(fn ($l) => $l[2] * (float) $l[1]->purchase_price), 2),
                'payment_method' => $method,
                'reference_no' => $data['reference_no'] ?? null,
                'created_by' => $userId,
            ]);

            foreach ($lines as [$medicine, $batch, $qty]) {
                $sale->items()->create([
                    'medicine_id' => $medicine->id,
                    'batch_id' => $batch->id,
                    'medicine_name' => trim("{$medicine->name} {$medicine->strength}"),
                    'batch_no' => $batch->batch_no,
                    'expiry_date' => $batch->expiry_date,
                    'qty' => $qty,
                    'unit_price' => $batch->sale_price,
                    'unit_cost' => $batch->purchase_price,
                    'line_total' => round($qty * (float) $batch->sale_price, 2),
                ]);
                $batch->decrement('qty', $qty);
                $this->move($batch, 'sale', -$qty, $sale->sale_no, $sale, $userId);
            }

            if ($patient) {
                $this->ledger($sale, 'charge', "Medicines {$sale->sale_no}", debit: $gross, userId: $userId);
                if ($discount > 0) {
                    $this->ledger($sale, 'discount', 'Pharmacy discount', credit: $discount, userId: $userId);
                }
                if ($paid > 0) {
                    $this->ledger($sale, 'payment', 'Pharmacy payment received', credit: $paid, userId: $userId, method: $method, reference: $data['reference_no'] ?? null);
                }
                if ($panel) {
                    app(PanelService::class)->bill($panel, $patient, $sale, 'pharmacy', $net - $paid, "Medicines {$sale->sale_no}", $userId);
                }
            }
            $prescription?->update(['pharmacy_sale_id' => $sale->id]);

            AuditLog::record('pharmacy_sale.created', $sale, ['net' => $net, 'discount' => $discount]);

            return $sale->load('items', 'patient:id,mr_no,name,phone', 'doctor:id,name', 'panel:id,name');
        }));
    }

    /** items[]: sale_item_id, qty. Goods value is reduced by the bill's discount share. */
    public function saleReturn(PharmacySale $sale, array $items, ?string $reason, int $userId): PharmacyReturn
    {
        return DocNumber::retry(fn () => DB::transaction(function () use ($sale, $items, $reason, $userId) {
            $sale = PharmacySale::lockForUpdate()->findOrFail($sale->id);
            $factor = (float) $sale->gross > 0 ? (float) $sale->net_amount / (float) $sale->gross : 1;

            $ret = PharmacyReturn::create([
                'return_no' => DocNumber::next(PharmacyReturn::class, 'return_no', 'PHR'),
                'pharmacy_sale_id' => $sale->id,
                'return_date' => today()->toDateString(),
                'amount' => 0,
                'reason' => $reason,
                'created_by' => $userId,
            ]);

            $amount = 0.0;
            $cost = 0.0;
            foreach ($items as $row) {
                if ((int) $row['qty'] <= 0) {
                    continue;
                }
                $item = $sale->items()->whereKey($row['sale_item_id'])->lockForUpdate()->firstOrFail();
                $left = $item->qty - $item->returned_qty;
                if ($row['qty'] > $left) {
                    throw ValidationException::withMessages(['items' => "{$item->medicine_name}: only {$left} can be returned."]);
                }
                $value = round($row['qty'] * (float) $item->unit_price * $factor, 2);
                $ret->items()->create(['pharmacy_sale_item_id' => $item->id, 'qty' => $row['qty'], 'amount' => $value]);
                $item->increment('returned_qty', $row['qty']);
                $batch = MedicineBatch::lockForUpdate()->findOrFail($item->batch_id);
                $batch->increment('qty', $row['qty']);
                $this->move($batch, 'sale_return', (int) $row['qty'], $ret->return_no, $ret, $userId);
                $amount += $value;
                $cost += $row['qty'] * (float) $item->unit_cost;
            }
            abort_if($amount <= 0, 422, 'Select at least one item to return.');

            // What the customer still owed on this bill is settled first; the rest is refunded in cash.
            $refundedBefore = (float) $sale->returns()->where('id', '!=', $ret->id)->sum('refund_amount');
            $due = (float) $sale->net_amount - (float) $sale->paid_amount - ((float) $sale->returned_amount - $refundedBefore);
            $refund = round(max(0, $amount - max(0, $due)), 2);

            $ret->update(['amount' => round($amount, 2), 'refund_amount' => $refund, 'cost_amount' => round($cost, 2)]);
            $sale->increment('returned_amount', round($amount, 2));

            if ($sale->patient_id) {
                $this->ledger($sale, 'return', "Medicines returned {$ret->return_no}", credit: round($amount, 2), userId: $userId);
                if ($refund > 0) {
                    $this->ledger($sale, 'refund', 'Pharmacy refund', debit: $refund, userId: $userId, method: 'cash');
                }
                // the unpaid part of a panel bill sits with the panel: reduce the panel's bill instead
                if ($sale->panel_id && $amount - $refund > 0) {
                    app(PanelService::class)->reverse($sale, $userId, "Returned {$ret->return_no}", $amount - $refund);
                }
            }
            AuditLog::record('pharmacy_return.created', $ret, ['amount' => $amount, 'refund' => $refund]);

            return $ret->load('items');
        }));
    }

    /* ------------------------------------------------------------------ stock */

    /** Damage / expiry write-off / physical count correction. $qty is signed. */
    public function adjust(MedicineBatch $batch, int $qty, string $reason, int $userId): MedicineBatch
    {
        return DB::transaction(function () use ($batch, $qty, $reason, $userId) {
            $batch = MedicineBatch::lockForUpdate()->findOrFail($batch->id);
            if ($batch->qty + $qty < 0) {
                throw ValidationException::withMessages(['qty' => "Batch has only {$batch->qty} units."]);
            }
            $batch->increment('qty', $qty);
            $this->move($batch, 'adjustment', $qty, null, null, $userId, null, $reason);
            AuditLog::record('stock.adjusted', $batch, ['qty' => $qty, 'reason' => $reason]);

            return $batch->refresh();
        });
    }

    protected function move(MedicineBatch $batch, string $type, int $qty, ?string $ref, ?Model $source, int $userId, ?string $date = null, ?string $reason = null): void
    {
        StockMovement::create([
            'medicine_id' => $batch->medicine_id,
            'batch_id' => $batch->id,
            'movement_date' => $date ?? today()->toDateString(),
            'type' => $type,
            'qty' => $qty,
            'reference' => $ref,
            'source_type' => $source ? $source::class : null,
            'source_id' => $source?->getKey(),
            'reason' => $reason,
            'created_by' => $userId,
        ]);
    }

    protected function ledger(PharmacySale $sale, string $type, string $description, float $debit = 0, float $credit = 0,
        ?int $userId = null, ?string $method = null, ?string $reference = null): void
    {
        LedgerEntry::create([
            'patient_id' => $sale->patient_id,
            'entry_date' => today()->toDateString(),
            'entry_type' => $type,
            'module' => 'pharmacy',
            'source_type' => PharmacySale::class,
            'source_id' => $sale->id,
            'description' => $description,
            'debit' => $debit,
            'credit' => $credit,
            'payment_method' => $method,
            'reference_no' => $reference,
            'created_by' => $userId,
        ]);
    }
}
