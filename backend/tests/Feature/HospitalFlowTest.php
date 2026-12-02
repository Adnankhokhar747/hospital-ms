<?php

namespace Tests\Feature;

use App\Models\Doctor;
use App\Models\Hospital;
use App\Models\Patient;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class HospitalFlowTest extends TestCase
{
    use RefreshDatabase;

    protected function makeHospital(array $attrs = []): Hospital
    {
        return Hospital::create($attrs + [
            'name' => 'H '.uniqid(), 'code' => 'H'.random_int(1000, 9999), 'status' => 'active',
            'modules' => ['opd', 'reports'],
        ]);
    }

    protected function admin(Hospital $h, string $role = 'hospital_admin'): User
    {
        return User::create(['hospital_id' => $h->id, 'name' => 'A', 'email' => uniqid().'@t.test', 'password' => 'secret123', 'role' => $role]);
    }

    public function test_super_admin_creates_hospital_with_modules_limits_and_admin(): void
    {
        Sanctum::actingAs(User::create(['name' => 'SA', 'email' => 'sa@t.test', 'password' => 'secret123', 'role' => 'super_admin']));

        $res = $this->postJson('/api/platform/hospitals', [
            'name' => 'City Hospital', 'code' => 'CITY', 'modules' => ['opd'],
            'max_doctors' => 1, 'max_patients' => 2,
            'admin_name' => 'City Admin', 'admin_email' => 'city@t.test', 'admin_password' => 'secret123',
        ])->assertCreated();

        $this->assertSame(['opd'], $res->json('modules'));
        $this->assertSame(1, $res->json('usage.users.used'));

        $this->postJson('/api/auth/login', ['email' => 'city@t.test', 'password' => 'secret123'])
            ->assertOk()->assertJsonPath('user.modules', ['opd']);
    }

    public function test_hospital_user_cannot_open_platform_routes(): void
    {
        Sanctum::actingAs($this->admin($this->makeHospital()));
        $this->getJson('/api/platform/hospitals')->assertForbidden();
    }

    public function test_limits_are_enforced(): void
    {
        $h = $this->makeHospital(['max_doctors' => 1, 'max_patients' => 1]);
        Sanctum::actingAs($this->admin($h));

        $doc = ['name' => 'D1', 'type' => 'internal', 'opd_share_type' => 'percent', 'referral_share_type' => 'percent'];
        $this->postJson('/api/doctors', $doc)->assertCreated();
        $this->postJson('/api/doctors', ['name' => 'D2'] + $doc)->assertStatus(422)->assertJsonValidationErrors('limit');
        // external referring doctors don't count against the limit
        $this->postJson('/api/doctors', ['name' => 'Ext', 'type' => 'external'] + $doc)->assertCreated();

        $this->postJson('/api/patients', ['name' => 'P1'])->assertCreated();
        $this->postJson('/api/patients', ['name' => 'P2'])->assertStatus(422);
    }

    public function test_disabled_module_is_blocked(): void
    {
        $h = $this->makeHospital(['modules' => ['opd']]);
        Sanctum::actingAs($this->admin($h));
        $this->getJson('/api/reports/daily-cash')->assertForbidden();
    }

    public function test_suspended_hospital_is_blocked(): void
    {
        $h = $this->makeHospital(['status' => 'suspended']);
        Sanctum::actingAs($this->admin($h));
        $this->getJson('/api/patients')->assertForbidden();
    }

    public function test_tokens_are_per_doctor_and_ledger_balances(): void
    {
        $h = $this->makeHospital();
        Sanctum::actingAs($this->admin($h));

        $d1 = $this->postJson('/api/doctors', ['name' => 'D1', 'type' => 'internal', 'consultation_fee' => 1000,
            'opd_share_type' => 'percent', 'opd_share_value' => 60, 'referral_share_type' => 'percent'])->json('id');
        $d2 = $this->postJson('/api/doctors', ['name' => 'D2', 'type' => 'internal', 'consultation_fee' => 500,
            'opd_share_type' => 'fixed', 'opd_share_value' => 300, 'referral_share_type' => 'percent'])->json('id');
        $ref = $this->postJson('/api/doctors', ['name' => 'Ref', 'type' => 'external', 'opd_share_type' => 'percent',
            'referral_share_type' => 'percent', 'referral_share_value' => 10])->json('id');
        $p = $this->postJson('/api/patients', ['name' => 'Ali'])->json('id');

        $this->postJson('/api/visits', ['patient_id' => $p, 'doctor_id' => $d1, 'referred_by_id' => $ref, 'discount' => 100, 'paid_amount' => 500])
            ->assertCreated()->assertJsonPath('token_no', 1)
            ->assertJsonPath('net_amount', '900.00')
            ->assertJsonPath('doctor_share', '540.00')
            ->assertJsonPath('referral_share', '90.00');
        $this->postJson('/api/visits', ['patient_id' => $p, 'doctor_id' => $d1])->assertJsonPath('token_no', 2);
        $v3 = $this->postJson('/api/visits', ['patient_id' => $p, 'doctor_id' => $d2])->assertJsonPath('token_no', 1);

        // 900-500 owed on first visit, others fully paid
        $this->getJson("/api/patients/{$p}/ledger")->assertJsonPath('closing_balance', 400);

        // cancel the D2 token -> refund, balance unchanged
        $this->patchJson('/api/visits/'.$v3->json('id').'/status', ['status' => 'cancelled'])->assertOk();
        $this->getJson("/api/patients/{$p}/ledger")->assertJsonPath('closing_balance', 400);

        $this->postJson("/api/patients/{$p}/payments", ['amount' => 400, 'payment_method' => 'cash'])
            ->assertCreated()->assertJsonPath('balance', 0);

        $this->getJson('/api/reports/doctor-opd')->assertOk()->assertJsonPath('totals.tokens', 2);
        $this->getJson('/api/reports/daily-cash')->assertOk()->assertJsonPath('net', 1900); // 500 + 1000 + 500 - 500 refund + 400
    }

    public function test_hospitals_cannot_see_each_others_data(): void
    {
        $a = $this->makeHospital();
        $b = $this->makeHospital();
        $pB = Patient::withoutGlobalScopes()->create(['hospital_id' => $b->id, 'mr_no' => 'B-1', 'name' => 'Secret']);

        Sanctum::actingAs($this->admin($a));
        $this->getJson("/api/patients/{$pB->id}")->assertNotFound();
        $this->getJson("/api/patients/{$pB->id}/ledger")->assertNotFound();
        $this->getJson('/api/patients')->assertJsonCount(0, 'data');
    }

    public function test_receptionist_cannot_give_discount_or_manage_doctors(): void
    {
        $h = $this->makeHospital();
        Sanctum::actingAs($this->admin($h, 'receptionist'));
        $this->postJson('/api/doctors', ['name' => 'X', 'type' => 'internal', 'opd_share_type' => 'percent', 'referral_share_type' => 'percent'])->assertForbidden();

        $d = Doctor::withoutGlobalScopes()->create(['hospital_id' => $h->id, 'name' => 'D', 'consultation_fee' => 100]);
        $p = Patient::withoutGlobalScopes()->create(['hospital_id' => $h->id, 'mr_no' => 'X-1', 'name' => 'P']);
        $this->postJson('/api/visits', ['patient_id' => $p->id, 'doctor_id' => $d->id, 'discount' => 50])->assertForbidden();
        $this->postJson('/api/visits', ['patient_id' => $p->id, 'doctor_id' => $d->id])->assertCreated();
    }
}
