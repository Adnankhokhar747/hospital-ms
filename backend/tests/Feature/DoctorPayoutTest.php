<?php

namespace Tests\Feature;

use App\Models\Doctor;
use App\Models\Hospital;
use App\Models\Patient;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class DoctorPayoutTest extends TestCase
{
    use RefreshDatabase;

    protected Hospital $h;
    protected User $admin;
    protected Doctor $doc;
    protected Doctor $ref;
    protected Patient $patient;

    protected function setUp(): void
    {
        parent::setUp();
        $this->h = Hospital::create(['name' => 'H', 'code' => 'H1', 'status' => 'active', 'modules' => ['opd', 'doctor_share', 'reports']]);
        $this->admin = User::create(['hospital_id' => $this->h->id, 'name' => 'A', 'email' => 'a@t.test', 'password' => 'secret123', 'role' => 'hospital_admin']);
        $this->doc = Doctor::withoutGlobalScopes()->create(['hospital_id' => $this->h->id, 'name' => 'Dr In', 'consultation_fee' => 1000, 'opd_share_type' => 'percent', 'opd_share_value' => 60]);
        $this->ref = Doctor::withoutGlobalScopes()->create(['hospital_id' => $this->h->id, 'name' => 'Dr Out', 'type' => 'external', 'referral_share_type' => 'fixed', 'referral_share_value' => 150]);
        $this->patient = Patient::withoutGlobalScopes()->create(['hospital_id' => $this->h->id, 'mr_no' => 'H1-1', 'name' => 'P']);
        Sanctum::actingAs($this->admin);
    }

    protected function book(bool $withRef = true): int
    {
        return $this->postJson('/api/visits', [
            'patient_id' => $this->patient->id, 'doctor_id' => $this->doc->id,
            'referred_by_id' => $withRef ? $this->ref->id : null,
        ])->assertCreated()->json('id');
    }

    public function test_earnings_payout_and_balance(): void
    {
        $this->book();
        $v2 = $this->book();

        $this->getJson('/api/doctor-share/summary')->assertOk()
            ->assertJsonPath('totals.opd_share', 1200)
            ->assertJsonPath('totals.referral_share', 300)
            ->assertJsonPath('totals.closing', 1500);

        // pay doctor 1000 by bank (reference required)
        $this->postJson('/api/doctor-share/payouts', ['doctor_id' => $this->doc->id, 'type' => 'payout', 'amount' => 1000, 'payment_method' => 'bank'])
            ->assertStatus(422);
        $p = $this->postJson('/api/doctor-share/payouts', ['doctor_id' => $this->doc->id, 'type' => 'payout', 'amount' => 1000, 'payment_method' => 'bank', 'reference_no' => 'TRX1'])
            ->assertCreated()->assertJsonPath('balance_now', 200);
        $this->assertStringStartsWith('DP-', $p->json('voucher_no'));

        // cannot overpay without advance flag
        $this->postJson('/api/doctor-share/payouts', ['doctor_id' => $this->doc->id, 'type' => 'payout', 'amount' => 500])->assertStatus(422);
        $this->postJson('/api/doctor-share/payouts', ['doctor_id' => $this->doc->id, 'type' => 'bonus', 'amount' => 50])->assertCreated();
        $this->postJson('/api/doctor-share/payouts', ['doctor_id' => $this->doc->id, 'type' => 'deduction', 'amount' => 20])->assertCreated()
            ->assertJsonPath('balance_now', 230);

        // statement running balance
        $st = $this->getJson("/api/doctor-share/doctors/{$this->doc->id}/statement")->assertOk();
        $this->assertSame(230, (int) $st->json('closing_balance'));
        $this->assertCount(4, $st->json('entries')); // 1 day OPD line + payout + bonus + deduction

        // cancelling a token removes its share -> balance goes down by 600
        $this->patchJson("/api/visits/{$v2}/status", ['status' => 'cancelled'])->assertOk();
        $this->getJson("/api/doctor-share/doctors/{$this->doc->id}/statement")->assertJsonPath('closing_balance', -370);

        // referrer still owed 150 (one valid visit)
        $this->getJson("/api/doctor-share/doctors/{$this->ref->id}/statement")->assertJsonPath('closing_balance', 150);
        $this->getJson("/api/doctor-share/doctors/{$this->ref->id}/earnings")->assertJsonPath('total', 150)->assertJsonCount(1, 'rows');

        // daily cash shows bank payout (not from cash drawer)
        $this->getJson('/api/reports/daily-cash')->assertJsonPath('doctor_payouts', 1000)->assertJsonPath('doctor_payouts_cash', 0);
    }

    public function test_doctor_login_sees_only_own_account(): void
    {
        $this->book();
        $docUser = User::create(['hospital_id' => $this->h->id, 'name' => 'D', 'email' => 'd@t.test', 'password' => 'secret123', 'role' => 'doctor']);
        $this->doc->update(['user_id' => $docUser->id]);

        Sanctum::actingAs($docUser);
        $this->getJson('/api/doctor-share/me')->assertOk()->assertJsonPath('0.balance', 600);
        $this->getJson("/api/doctor-share/doctors/{$this->doc->id}/statement")->assertOk();
        $this->getJson("/api/doctor-share/doctors/{$this->ref->id}/statement")->assertForbidden();
        $this->getJson('/api/doctor-share/summary')->assertForbidden();
        $this->postJson('/api/doctor-share/payouts', ['doctor_id' => $this->doc->id, 'type' => 'payout', 'amount' => 1])->assertForbidden();
    }

    public function test_module_off_blocks_payouts_and_only_admin_deletes(): void
    {
        $this->book(false);
        $id = $this->postJson('/api/doctor-share/payouts', ['doctor_id' => $this->doc->id, 'type' => 'payout', 'amount' => 100])->json('id');

        $acc = User::create(['hospital_id' => $this->h->id, 'name' => 'Acc', 'email' => 'acc@t.test', 'password' => 'secret123', 'role' => 'accountant']);
        Sanctum::actingAs($acc);
        $this->deleteJson("/api/doctor-share/payouts/{$id}")->assertForbidden();

        Sanctum::actingAs($this->admin);
        $this->deleteJson("/api/doctor-share/payouts/{$id}")->assertNoContent();

        $this->h->update(['modules' => ['opd']]);
        $this->admin->refresh();
        $this->getJson('/api/doctor-share/summary')->assertForbidden();
    }
}
