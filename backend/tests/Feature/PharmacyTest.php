<?php

namespace Tests\Feature;

use App\Models\Hospital;
use App\Models\MedicineBatch;
use App\Models\Patient;
use App\Models\User;
use App\Support\Tenant;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class PharmacyTest extends TestCase
{
    use RefreshDatabase;

    protected Hospital $h;
    protected User $pharmacist;
    protected int $med;
    protected int $supplier;

    protected function setUp(): void
    {
        parent::setUp();
        $this->h = Hospital::create(['name' => 'H', 'code' => 'H1', 'status' => 'active', 'modules' => ['opd', 'laboratory', 'pharmacy', 'reports']]);
        $this->pharmacist = $this->user('pharmacist');
        Sanctum::actingAs($this->pharmacist);

        $this->med = $this->postJson('/api/pharmacy/medicines', ['name' => 'Panadol', 'strength' => '500mg', 'form' => 'Tablet', 'reorder_level' => 50, 'barcode' => '123456'])
            ->assertCreated()->json('id');
        $this->supplier = $this->postJson('/api/pharmacy/suppliers', ['name' => 'ABC Distributors', 'opening_balance' => 1000])->assertCreated()->json('id');

        // 2 batches: one expires sooner (sold first), plus one already expired (never sold)
        $this->postJson('/api/pharmacy/purchases', [
            'supplier_id' => $this->supplier, 'invoice_no' => 'INV-1', 'discount' => 100,
            'items' => [
                ['medicine_id' => $this->med, 'batch_no' => 'LATE', 'expiry_date' => today()->addYear()->toDateString(), 'qty' => 100, 'bonus_qty' => 0, 'purchase_price' => 5, 'sale_price' => 8],
                ['medicine_id' => $this->med, 'batch_no' => 'SOON', 'expiry_date' => today()->addMonth()->toDateString(), 'qty' => 50, 'bonus_qty' => 10, 'purchase_price' => 6, 'sale_price' => 9],
                ['medicine_id' => $this->med, 'batch_no' => 'OLD', 'expiry_date' => today()->subDay()->toDateString(), 'qty' => 20, 'purchase_price' => 5, 'sale_price' => 8],
            ],
        ])->assertCreated()->assertJsonPath('net_amount', '800.00');
    }

    protected function tearDown(): void
    {
        Tenant::set(null);
        parent::tearDown();
    }

    protected function user(string $role): User
    {
        return User::create(['hospital_id' => $this->h->id, 'name' => $role, 'email' => $role.'@t.test', 'password' => 'secret123', 'role' => $role]);
    }

    protected function batch(string $no): MedicineBatch
    {
        return MedicineBatch::withoutGlobalScopes()->where('batch_no', $no)->firstOrFail();
    }

    public function test_stock_and_fefo_sale_never_sells_expired(): void
    {
        $this->getJson('/api/pharmacy/medicines')->assertJsonPath('0.stock', 160)->assertJsonPath('0.expired_stock', 20);
        $this->assertSame(60, $this->batch('SOON')->qty); // bonus added

        // 70 units: 60 from SOON (earliest expiry) + 10 from LATE
        $sale = $this->postJson('/api/pharmacy/sales', ['customer_name' => 'Walk in', 'items' => [['medicine_id' => $this->med, 'qty' => 70]]])
            ->assertCreated();
        $this->assertSame([['SOON', 60], ['LATE', 10]], collect($sale->json('items'))->map(fn ($i) => [$i['batch_no'], $i['qty']])->all());
        $this->assertSame('620.00', $sale->json('net_amount')); // 60*9 + 10*8
        $this->assertSame(0, $this->batch('SOON')->qty);
        $this->assertSame(20, $this->batch('OLD')->qty);

        // only 90 sellable left; asking for 91 fails
        $this->postJson('/api/pharmacy/sales', ['items' => [['medicine_id' => $this->med, 'qty' => 91]]])->assertStatus(422);

        // POS search by barcode
        $this->getJson('/api/pharmacy/pos-search?q=123456')->assertJsonPath('0.stock', 90)->assertJsonPath('0.price', 8);
    }

    public function test_patient_credit_sale_return_and_ledger(): void
    {
        $p = Patient::withoutGlobalScopes()->create(['hospital_id' => $this->h->id, 'mr_no' => 'H1-1', 'name' => 'Ali']);
        // 10 x 9 = 90, discount 10 -> 80, pays 30 -> owes 50
        $sale = $this->postJson('/api/pharmacy/sales', ['patient_id' => $p->id, 'discount' => 10, 'paid_amount' => 30, 'items' => [['medicine_id' => $this->med, 'qty' => 10]]])
            ->assertCreated()->assertJsonPath('net_amount', '80.00');
        $this->getJson("/api/patients/{$p->id}/ledger")->assertJsonPath('closing_balance', 50);

        // returns 5 tabs: value 5*9*(80/90)=40 -> settles 40 of the 50 due, no cash back
        $itemId = $sale->json('items.0.id');
        $r = $this->postJson("/api/pharmacy/sales/{$sale->json('id')}/returns", ['items' => [['sale_item_id' => $itemId, 'qty' => 5]]])->assertCreated();
        $this->assertEquals(40, $r->json('return.amount'));
        $this->assertEquals(0, $r->json('return.refund_amount'));
        $this->getJson("/api/patients/{$p->id}/ledger")->assertJsonPath('closing_balance', 10);

        // returns remaining 5: value 40, due 10 -> refund 30 cash
        $r = $this->postJson("/api/pharmacy/sales/{$sale->json('id')}/returns", ['items' => [['sale_item_id' => $itemId, 'qty' => 5]]])->assertCreated();
        $this->assertEquals(30, $r->json('return.refund_amount'));
        $this->getJson("/api/patients/{$p->id}/ledger")->assertJsonPath('closing_balance', 0);

        // nothing left to return
        $this->postJson("/api/pharmacy/sales/{$sale->json('id')}/returns", ['items' => [['sale_item_id' => $itemId, 'qty' => 1]]])->assertStatus(422);
        $this->assertSame(60, $this->batch('SOON')->qty);
    }

    public function test_supplier_ledger_return_adjustment_and_stock_card(): void
    {
        $this->getJson('/api/pharmacy/suppliers')->assertJsonPath('0.balance', 1800); // 1000 opening + 800

        $this->postJson('/api/pharmacy/supplier-payments', ['supplier_id' => $this->supplier, 'amount' => 500, 'payment_method' => 'bank'])->assertStatus(422);
        $this->postJson('/api/pharmacy/supplier-payments', ['supplier_id' => $this->supplier, 'amount' => 500, 'payment_method' => 'cash'])->assertCreated();

        // return expired batch to supplier at its cost
        $old = $this->batch('OLD');
        $ret = $this->postJson('/api/pharmacy/purchase-returns', ['supplier_id' => $this->supplier, 'items' => [['batch_id' => $old->id, 'qty' => 20]]])->assertCreated();
        $returnValue = (float) $ret->json('amount');
        $this->assertGreaterThan(0, $returnValue);

        $ledger = $this->getJson("/api/pharmacy/suppliers/{$this->supplier}/ledger")->assertOk();
        $this->assertEquals(round(1800 - 500 - $returnValue, 2), $ledger->json('balance_now'));

        // damage write-off
        $late = $this->batch('LATE');
        $this->postJson("/api/pharmacy/batches/{$late->id}/adjust", ['qty' => -5, 'reason' => 'Broken strip'])->assertOk()->assertJsonPath('qty', 95);
        $this->postJson("/api/pharmacy/batches/{$late->id}/adjust", ['qty' => -500, 'reason' => 'x'])->assertStatus(422);

        $card = $this->getJson("/api/pharmacy/medicines/{$this->med}/stock-card")->assertOk();
        $this->assertSame(180, $card->json('in'));
        $this->assertSame(25, $card->json('out'));
        $this->assertSame(155, $card->json('closing'));
    }

    public function test_reports_and_daily_cash_include_walk_in_and_supplier_payment(): void
    {
        $this->postJson('/api/pharmacy/sales', ['items' => [['medicine_id' => $this->med, 'qty' => 10]]])->assertCreated(); // 90 walk-in
        $this->postJson('/api/pharmacy/supplier-payments', ['supplier_id' => $this->supplier, 'amount' => 40, 'payment_method' => 'cash'])->assertCreated();

        $rep = $this->getJson('/api/pharmacy/reports/sales')->assertOk();
        $this->assertEquals(90, $rep->json('net_sales'));
        $this->assertGreaterThan(0, $rep->json('profit'));

        $this->getJson('/api/pharmacy/reports/expiry?days=60')->assertOk()->assertJsonCount(2); // SOON + expired OLD
        $this->getJson('/api/pharmacy/reports/payables')->assertJsonPath('total', 1760);

        Sanctum::actingAs($this->user('hospital_admin'));
        $cash = $this->getJson('/api/reports/daily-cash')->assertOk();
        $this->assertEquals(90, $cash->json('net'));
        $this->assertEquals(40, $cash->json('supplier_payments_cash'));
        $this->assertEquals(50, $cash->json('cash_in_hand'));
        $this->assertEquals(90, $cash->json('by_module.pharmacy'));
    }

    public function test_roles(): void
    {
        Sanctum::actingAs($this->user('receptionist'));
        $this->getJson('/api/pharmacy/medicines')->assertForbidden();

        Sanctum::actingAs($this->user('accountant'));
        $this->getJson('/api/pharmacy/reports/stock')->assertOk();
        $this->postJson('/api/pharmacy/sales', ['items' => [['medicine_id' => $this->med, 'qty' => 1]]])->assertForbidden();
        $this->postJson('/api/pharmacy/supplier-payments', ['supplier_id' => $this->supplier, 'amount' => 1, 'payment_method' => 'cash'])->assertCreated();

        // pharmacist and lab tech can search / register patients at their counters
        Sanctum::actingAs($this->pharmacist);
        $this->getJson('/api/patients?search=a')->assertOk();
        Sanctum::actingAs($this->user('lab'));
        $this->postJson('/api/patients', ['name' => 'Lab walk-in'])->assertCreated();
        $this->getJson('/api/doctors')->assertOk();
    }
}
