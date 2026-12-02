<?php

namespace Tests\Feature;

use App\Models\Doctor;
use App\Models\Hospital;
use App\Models\LabTest;
use App\Models\Patient;
use App\Models\User;
use App\Support\Tenant;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class LaboratoryTest extends TestCase
{
    use RefreshDatabase;

    protected Hospital $h;
    protected User $admin;
    protected Patient $female;
    protected Doctor $ref;

    protected function setUp(): void
    {
        parent::setUp();
        $this->h = Hospital::create(['name' => 'H', 'code' => 'H1', 'status' => 'active', 'modules' => ['opd', 'laboratory', 'doctor_share', 'reports']]);
        $this->admin = $this->user('hospital_admin');
        $this->female = Patient::withoutGlobalScopes()->create(['hospital_id' => $this->h->id, 'mr_no' => 'H1-1', 'name' => 'Ayesha', 'gender' => 'female']);
        $this->ref = Doctor::withoutGlobalScopes()->create(['hospital_id' => $this->h->id, 'name' => 'Ref', 'type' => 'external', 'lab_share_type' => 'percent', 'lab_share_value' => 20]);
        Sanctum::actingAs($this->admin);
        $this->postJson('/api/lab/tests/import-defaults')->assertOk();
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

    protected function testId(string $code): int
    {
        return LabTest::withoutGlobalScopes()->where('hospital_id', $this->h->id)->where('code', $code)->value('id');
    }

    public function test_import_is_idempotent_and_scoped(): void
    {
        $count = LabTest::withoutGlobalScopes()->where('hospital_id', $this->h->id)->count();
        $this->assertGreaterThan(20, $count);
        $this->postJson('/api/lab/tests/import-defaults')->assertJsonPath('imported', 0);

        $other = Hospital::create(['name' => 'O', 'code' => 'O1', 'status' => 'active', 'modules' => ['laboratory']]);
        Sanctum::actingAs(User::create(['hospital_id' => $other->id, 'name' => 'x', 'email' => 'x@t.test', 'password' => 'secret123', 'role' => 'hospital_admin']));
        $this->getJson('/api/lab/tests')->assertJsonCount(0);
    }

    public function test_full_lab_flow_with_flags_ledger_and_commission(): void
    {
        $cbc = $this->testId('CBC');
        $bsr = $this->testId('BSR');

        $order = $this->postJson('/api/lab/orders', [
            'patient_id' => $this->female->id, 'test_ids' => [$cbc, $bsr], 'referred_by_id' => $this->ref->id,
            'discount' => 50, 'paid_amount' => 400,
        ])->assertCreated()
            ->assertJsonPath('gross', '750.00')
            ->assertJsonPath('net_amount', '700.00')
            ->assertJsonPath('referral_share', '140.00');
        $id = $order->json('id');
        $this->assertStringStartsWith('LAB-', $order->json('order_no'));

        // patient owes 300
        $this->getJson("/api/patients/{$this->female->id}/ledger")->assertJsonPath('closing_balance', 300);

        // lab tech collects and enters results
        Sanctum::actingAs($this->user('lab'));
        $this->postJson("/api/lab/orders/{$id}/collect")->assertOk()->assertJsonPath('status', 'collected');

        $show = $this->getJson("/api/lab/orders/{$id}")->json();
        $cbcItem = collect($show['items'])->firstWhere('lab_test_id', $cbc);
        $hbParam = collect($cbcItem['test']['parameters'])->firstWhere('name', 'Hemoglobin');

        // Female Hb range is 12-15 -> 11 is Low, and 16 would be High (male range irrelevant)
        $res = $this->putJson("/api/lab/orders/{$id}/items/{$cbcItem['id']}/results", ['values' => [$hbParam['id'] => '11']])->assertOk();
        $hb = collect(collect($res->json('items'))->firstWhere('id', $cbcItem['id'])['results'])->firstWhere('parameter_name', 'Hemoglobin');
        $this->assertSame('L', $hb['flag']);
        $this->assertSame('12 - 15', $hb['normal_range']);
        $this->assertSame('in_progress', $res->json('status'));

        $this->postJson("/api/lab/orders/{$id}/items/{$cbcItem['id']}/verify")->assertOk();

        // lab tech cannot change a verified report
        $this->putJson("/api/lab/orders/{$id}/items/{$cbcItem['id']}/results", ['values' => [$hbParam['id'] => '12']])->assertForbidden();

        $bsrItem = collect($show['items'])->firstWhere('lab_test_id', $bsr);
        $param = $bsrItem['test']['parameters'][0]['id'];
        $this->putJson("/api/lab/orders/{$id}/items/{$bsrItem['id']}/results", ['values' => [$param => '180'], 'verify' => true])
            ->assertOk()->assertJsonPath('status', 'completed');

        // verified order cannot be cancelled
        Sanctum::actingAs($this->admin);
        $this->postJson("/api/lab/orders/{$id}/cancel")->assertStatus(422);

        // receive the due
        $this->postJson("/api/lab/orders/{$id}/payments", ['amount' => 500, 'payment_method' => 'cash'])->assertStatus(422);
        $this->postJson("/api/lab/orders/{$id}/payments", ['amount' => 300, 'payment_method' => 'cash'])->assertOk()->assertJsonPath('paid_amount', '700.00');
        $this->getJson("/api/patients/{$this->female->id}/ledger")->assertJsonPath('closing_balance', 0);

        // referring doctor earned lab commission
        $this->getJson("/api/doctor-share/doctors/{$this->ref->id}/statement")->assertJsonPath('closing_balance', 140);
        $this->getJson('/api/doctor-share/summary')->assertJsonPath('totals.lab_share', 140);

        $this->getJson('/api/reports/lab-tests')->assertOk()->assertJsonPath('orders', 1)->assertJsonPath('tests_count', 2)->assertJsonPath('net', 700);
    }

    public function test_cancel_reverses_ledger_and_commission(): void
    {
        $id = $this->postJson('/api/lab/orders', ['patient_id' => $this->female->id, 'test_ids' => [$this->testId('HB')], 'referred_by_id' => $this->ref->id])
            ->assertCreated()->json('id');
        $this->postJson("/api/lab/orders/{$id}/cancel", ['reason' => 'wrong test'])->assertOk()->assertJsonPath('status', 'cancelled');
        $this->getJson("/api/patients/{$this->female->id}/ledger")->assertJsonPath('closing_balance', 0);
        $this->getJson("/api/doctor-share/doctors/{$this->ref->id}/statement")->assertJsonPath('closing_balance', 0);
    }

    public function test_roles(): void
    {
        Sanctum::actingAs($this->user('receptionist'));
        $id = $this->postJson('/api/lab/orders', ['patient_id' => $this->female->id, 'test_ids' => [$this->testId('HB')]])->assertCreated()->json('id');
        $this->postJson('/api/lab/orders', ['patient_id' => $this->female->id, 'test_ids' => [$this->testId('HB')], 'discount' => 10])->assertForbidden();
        $this->postJson("/api/lab/orders/{$id}/collect")->assertForbidden();
        $this->postJson('/api/lab/tests', [])->assertForbidden();

        Sanctum::actingAs($this->user('pharmacist'));
        $this->getJson('/api/lab/orders')->assertForbidden();
    }
}
