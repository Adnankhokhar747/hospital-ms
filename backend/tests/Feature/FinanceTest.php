<?php

namespace Tests\Feature;

use App\Models\Doctor;
use App\Models\Hospital;
use App\Models\Patient;
use App\Models\User;
use App\Support\Tenant;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class FinanceTest extends TestCase
{
    use RefreshDatabase;

    protected Hospital $h;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-12-10 10:00:00');
        $this->h = Hospital::create(['name' => 'H', 'code' => 'H1', 'status' => 'active', 'modules' => array_keys(config('hms.modules'))]);
        Sanctum::actingAs($this->user('hospital_admin'));
    }

    protected function tearDown(): void
    {
        Tenant::set(null);
        Carbon::setTestNow();
        parent::tearDown();
    }

    protected function user(string $role): User
    {
        return User::create(['hospital_id' => $this->h->id, 'name' => $role, 'email' => $role.'@t.test', 'password' => 'secret123', 'role' => $role]);
    }

    protected function category(string $name): int
    {
        return collect($this->getJson('/api/finance/categories')->json())->firstWhere('name', $name)['id'];
    }

    public function test_expenses_profit_loss_cash_and_pdfs(): void
    {
        $this->postJson('/api/finance/categories/defaults')->assertOk();
        $rent = $this->category('Rent');

        // OPD: fee 1000, doctor share 60% = 600, paid in cash
        $doctor = Doctor::withoutGlobalScopes()->create(['hospital_id' => $this->h->id, 'name' => 'Dr A', 'type' => 'internal', 'consultation_fee' => 1000,
            'followup_fee' => 500, 'followup_days' => 7, 'opd_share_type' => 'percent', 'opd_share_value' => 60]);
        $p = Patient::withoutGlobalScopes()->create(['hospital_id' => $this->h->id, 'mr_no' => 'H1-1', 'name' => 'Ali']);
        $this->postJson('/api/visits', ['patient_id' => $p->id, 'doctor_id' => $doctor->id, 'paid_amount' => 1000, 'payment_method' => 'cash'])->assertCreated();

        // expenses: bank needs reference
        $this->postJson('/api/finance/expenses', ['expense_date' => '2026-12-10', 'expense_category_id' => $rent, 'amount' => 300, 'payment_method' => 'bank'])->assertStatus(422);
        $this->postJson('/api/finance/expenses', ['expense_date' => '2026-12-11', 'expense_category_id' => $rent, 'amount' => 300, 'payment_method' => 'cash'])->assertStatus(422); // future
        $id = $this->postJson('/api/finance/expenses', ['expense_date' => '2026-12-10', 'expense_category_id' => $rent, 'amount' => 300, 'payment_method' => 'cash', 'paid_to' => 'Owner'])
            ->assertCreated()->assertJsonPath('voucher_no', 'EXP-2612-0001')->json('id');

        $pl = $this->getJson('/api/finance/profit-loss?from=2026-12-01&to=2026-12-31')->assertOk();
        $this->assertEquals(1000, $pl->json('income.opd'));
        $this->assertEquals(600, $pl->json('direct_costs.doctor_opd_share'));
        $this->assertEquals(400, $pl->json('gross_profit'));
        $this->assertEquals(300, $pl->json('operating_expenses.by_category.Rent'));
        $this->assertEquals(100, $pl->json('net_profit'));

        // cash: 1000 in - 300 expense
        $cash = $this->getJson('/api/reports/daily-cash')->assertOk();
        $this->assertEquals(300, $cash->json('expenses_cash'));
        $this->assertEquals(700, $cash->json('cash_in_hand'));
        $this->getJson('/api/finance/cash-flow')->assertOk()->assertJsonPath('net_cash_flow', 700);
        $this->assertCount(6, $this->getJson('/api/finance/trend')->json());

        // PDFs
        $this->get('/api/finance/pdf/profit-loss?from=2026-12-01&to=2026-12-31')->assertOk()->assertHeader('content-type', 'application/pdf');
        $this->get('/api/reports/daily-cash/pdf')->assertOk()->assertHeader('content-type', 'application/pdf');
        $this->get('/api/finance/pdf/expenses')->assertOk()->assertHeader('content-type', 'application/pdf');

        // a category in use is deactivated, not deleted; accountant cannot delete expenses
        $this->deleteJson("/api/finance/categories/{$rent}")->assertOk();
        Sanctum::actingAs($this->user('accountant'));
        $this->getJson('/api/finance/expenses')->assertOk()->assertJsonPath('total', 300);
        $this->deleteJson("/api/finance/expenses/{$id}")->assertForbidden();
        Sanctum::actingAs($this->user('receptionist'));
        $this->getJson('/api/finance/profit-loss')->assertForbidden();
    }

    public function test_salaries_and_payslip_pdf_in_profit_loss(): void
    {
        $e = $this->postJson('/api/hrm/employees', ['name' => 'Nurse', 'employment_type' => 'permanent', 'join_date' => '2025-01-01', 'status' => 'active', 'basic_salary' => 30000])
            ->assertCreated()->json('id');
        $run = $this->postJson('/api/hrm/payroll/generate', ['month' => '2026-11'])->assertCreated();
        $slip = $run->json('payslips.0.id');

        // draft payroll is not yet an expense
        $this->assertEquals(0, $this->getJson('/api/finance/profit-loss?from=2026-11-01&to=2026-11-30')->json('operating_expenses.salaries'));
        $this->postJson("/api/hrm/payroll/{$run->json('id')}/finalize")->assertOk();
        $pl = $this->getJson('/api/finance/profit-loss?from=2026-11-01&to=2026-11-30');
        $this->assertEquals(30000, $pl->json('operating_expenses.salaries'));
        $this->assertEquals(-30000, $pl->json('net_profit'));
        // a period that does not contain the month start leaves it out
        $this->assertEquals(0, $this->getJson('/api/finance/profit-loss?from=2026-11-15&to=2026-11-30')->json('operating_expenses.salaries'));

        $this->get("/api/hrm/payslips/{$slip}/pdf")->assertOk()->assertHeader('content-type', 'application/pdf');
        $this->assertNotNull($e);
    }
}
