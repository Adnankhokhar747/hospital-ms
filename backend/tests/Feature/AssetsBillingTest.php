<?php

namespace Tests\Feature;

use App\Models\Hospital;
use App\Models\User;
use App\Support\Tenant;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AssetsBillingTest extends TestCase
{
    use RefreshDatabase;

    protected Hospital $h;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-12-10 10:00:00');
        $this->h = Hospital::create(['name' => 'H', 'code' => 'H1', 'status' => 'active', 'modules' => array_keys(config('hms.modules')),
            'subscription_expires_at' => '2026-12-20']);
    }

    protected function tearDown(): void
    {
        Tenant::set(null);
        Carbon::setTestNow();
        parent::tearDown();
    }

    protected function user(string $role, ?int $hospitalId = null): User
    {
        return User::create(['hospital_id' => $role === 'super_admin' ? null : ($hospitalId ?? $this->h->id), 'name' => $role,
            'email' => $role.uniqid().'@t.test', 'password' => 'secret123', 'role' => $role]);
    }

    public function test_assets_register_maintenance_depreciation_and_disposal(): void
    {
        Sanctum::actingAs($this->user('hospital_admin'));
        $this->postJson('/api/assets/categories/defaults')->assertOk()->assertJson(['created' => 8]);
        $cat = collect($this->getJson('/api/assets/meta')->json('categories'))->firstWhere('name', 'Medical Equipment');
        $this->assertSame(7, $cat['useful_life_years']);

        // bank purchase needs a reference
        $base = ['name' => 'X-Ray', 'asset_category_id' => $cat['id'], 'quantity' => 1, 'purchase_date' => '2026-01-15',
            'purchase_cost' => 120000, 'salvage_value' => 36000, 'useful_life_years' => 7, 'condition' => 'good', 'status' => 'in_use', 'payment_method' => 'bank'];
        $this->postJson('/api/assets', $base)->assertStatus(422)->assertJsonValidationErrors('reference_no');
        $a = $this->postJson('/api/assets', $base + ['reference_no' => 'TRX1', 'next_service_date' => '2026-12-15'])->assertCreated()->json();
        $this->assertSame('AST-00001', $a['asset_code']);
        // (120000 - 36000) / 84 months = 1000 per month; Jan..Dec 2026 = 12 months
        $this->assertEquals(1000, $a['monthly_depreciation']);
        $this->assertEquals(12000, $a['accumulated_depreciation']);
        $this->assertEquals(108000, $a['book_value']);
        $this->assertContains('service_due', $a['alerts']);

        // maintenance with cost -> expense booked, service date moves on
        $this->postJson("/api/assets/{$a['id']}/maintenance", ['service_date' => '2026-12-10', 'type' => 'preventive', 'description' => 'Tube check',
            'vendor' => 'GE', 'cost' => 2500, 'payment_method' => 'cash', 'next_due_date' => '2027-06-10'])->assertOk()
            ->assertJsonPath('next_service_date', '2027-06-10')->assertJsonPath('alerts', []);
        $this->assertDatabaseHas('expenses', ['amount' => 2500, 'paid_to' => 'GE']);

        // P&L: depreciation of December = 1000; expenses 2500
        $pl = $this->getJson('/api/finance/profit-loss?from=2026-12-01&to=2026-12-31')->assertOk()->json('operating_expenses');
        $this->assertEquals(1000, $pl['depreciation']);
        $this->assertEquals(3500, $pl['total']);
        // cash flow: asset bought in January is not in December's cash flow
        $this->assertEquals(0, $this->getJson('/api/finance/cash-flow?from=2026-12-01&to=2026-12-31')->json('out.asset_purchases'));
        $this->assertEquals(120000, $this->getJson('/api/finance/cash-flow?from=2026-01-01&to=2026-12-31')->json('out.asset_purchases'));

        // with history it cannot be deleted, only disposed; then depreciation stops
        $this->deleteJson("/api/assets/{$a['id']}")->assertStatus(422);
        $this->postJson("/api/assets/{$a['id']}/dispose", ['disposed_on' => '2026-12-10', 'disposal_value' => 90000])->assertOk()->assertJsonPath('status', 'disposed');
        $this->assertEquals(0, $this->getJson('/api/assets/summary')->json('count'));
        $this->putJson("/api/assets/{$a['id']}", $base)->assertStatus(422);

        // module + role guard
        Sanctum::actingAs($this->user('receptionist'));
        $this->getJson('/api/assets')->assertForbidden();
        Sanctum::actingAs($this->user('accountant'));
        $this->getJson('/api/assets')->assertOk();
    }

    public function test_billing_invoice_payment_extends_subscription(): void
    {
        Sanctum::actingAs($this->user('super_admin'));
        $plan = $this->postJson('/api/platform/plans', ['name' => 'Pro', 'price' => 10000, 'billing_months' => 1, 'modules' => ['opd', 'reports'],
            'max_doctors' => 3, 'max_users' => 4])->assertCreated()->json();
        $this->postJson("/api/platform/hospitals/{$this->h->id}/apply-plan", ['plan_id' => $plan['id'], 'billing_price' => 9000])->assertOk()
            ->assertJsonPath('max_doctors', 3)->assertJsonPath('modules', ['opd', 'reports']);
        $this->putJson('/api/platform/settings', ['company_name' => 'Owner Co', 'tax_percent' => 10, 'invoice_due_days' => 5, 'reminder_days' => 15])->assertOk();

        // next period starts the day after expiry (2026-12-21 .. 2027-01-20)
        $this->getJson("/api/platform/hospitals/{$this->h->id}/invoice-quote")->assertJson(['period_from' => '2026-12-21', 'period_to' => '2027-01-20', 'amount' => 9000]);
        $inv = $this->postJson('/api/platform/invoices', ['hospital_id' => $this->h->id, 'type' => 'subscription', 'discount' => 1000])->assertCreated()->json();
        $this->assertEquals(8800, $inv['total']); // (9000 - 1000) + 10%
        $this->assertSame('2026-12-15', $inv['due_date']);
        $this->postJson('/api/platform/invoices', ['hospital_id' => $this->h->id, 'type' => 'subscription'])->assertStatus(422); // same period twice

        // part payment: no extension yet; full payment extends to the period end
        $this->postJson("/api/platform/invoices/{$inv['id']}/payments", ['amount' => 9999, 'payment_method' => 'cash'])->assertStatus(422);
        $this->postJson("/api/platform/invoices/{$inv['id']}/payments", ['amount' => 3000, 'payment_method' => 'bank'])->assertStatus(422); // needs reference
        $this->postJson("/api/platform/invoices/{$inv['id']}/payments", ['amount' => 3000, 'payment_method' => 'cash'])->assertOk()->assertJsonPath('status', 'partial');
        $this->assertSame('2026-12-20', $this->h->fresh()->subscription_expires_at->toDateString());
        $res = $this->postJson("/api/platform/invoices/{$inv['id']}/payments", ['amount' => 5800, 'payment_method' => 'bank', 'reference_no' => 'IB-1'])->assertOk()
            ->assertJsonPath('status', 'paid');
        $this->assertSame('2027-01-20', $this->h->fresh()->subscription_expires_at->toDateString());

        // removing a payment rolls the extension back
        $this->deleteJson('/api/platform/payments/'.$res['payments'][1]['id'])->assertOk()->assertJsonPath('status', 'partial');
        $this->assertSame('2026-12-20', $this->h->fresh()->subscription_expires_at->toDateString());
        $this->postJson("/api/platform/invoices/{$inv['id']}/cancel")->assertStatus(422); // has a payment

        $sum = $this->getJson('/api/platform/billing/summary')->assertOk()->json();
        $this->assertEquals(5800, $sum['outstanding']);
        $this->assertEquals(9000, $sum['mrr']);
        $this->assertCount(1, $sum['expiring']);

        // auto renewal: nothing new while the open invoice covers the next period
        $this->postJson('/api/platform/invoices/generate-due')->assertJson(['created' => []]);

        // hospital admin sees own subscription and invoice, not other hospitals'
        $other = Hospital::create(['name' => 'O', 'code' => 'O1', 'status' => 'active', 'modules' => []]);
        Sanctum::actingAs($this->user('hospital_admin'));
        $this->getJson('/api/subscription')->assertOk()->assertJsonPath('outstanding', 5800)->assertJsonPath('pay_to.company_name', 'Owner Co');
        $this->getJson("/api/subscription/invoices/{$inv['id']}")->assertOk();
        Sanctum::actingAs($this->user('hospital_admin', $other->id));
        $this->getJson("/api/subscription/invoices/{$inv['id']}")->assertNotFound();
        $this->getJson('/api/platform/invoices')->assertForbidden();
    }
}
