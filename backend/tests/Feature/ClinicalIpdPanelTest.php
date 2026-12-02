<?php

namespace Tests\Feature;

use App\Models\Doctor;
use App\Models\Hospital;
use App\Models\LabTest;
use App\Models\Medicine;
use App\Models\MedicineBatch;
use App\Models\Patient;
use App\Models\User;
use App\Support\Tenant;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/** Phase 9: prescriptions, panel billing, IPD, online lab report, settings & activity log. */
class ClinicalIpdPanelTest extends TestCase
{
    use RefreshDatabase;

    protected Hospital $h;
    protected User $admin;
    protected Patient $patient;
    protected Doctor $doctor;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-12-10 10:00:00');
        $this->h = Hospital::create(['name' => 'H', 'code' => 'H1', 'status' => 'active', 'modules' => array_keys(config('hms.modules'))]);
        $this->admin = $this->user('hospital_admin');
        $this->patient = Patient::withoutGlobalScopes()->create(['hospital_id' => $this->h->id, 'mr_no' => 'H1-1', 'name' => 'Bilal', 'gender' => 'male', 'age' => 40]);
        $this->doctor = Doctor::withoutGlobalScopes()->create(['hospital_id' => $this->h->id, 'name' => 'Dr. Asif', 'type' => 'internal',
            'consultation_fee' => 1000, 'opd_share_type' => 'percent', 'opd_share_value' => 50]);
    }

    protected function tearDown(): void
    {
        Tenant::set(null);
        Carbon::setTestNow();
        parent::tearDown();
    }

    protected function user(string $role): User
    {
        return User::create(['hospital_id' => $this->h->id, 'name' => $role, 'email' => $role.uniqid().'@t.test', 'password' => 'secret123', 'role' => $role]);
    }

    public function test_prescription_written_by_own_doctor_and_dispensed_by_store(): void
    {
        $docUser = $this->user('doctor');
        $this->doctor->update(['user_id' => $docUser->id]);
        $other = Doctor::withoutGlobalScopes()->create(['hospital_id' => $this->h->id, 'name' => 'Other', 'type' => 'internal', 'consultation_fee' => 500]);
        $otherUser = $this->user('doctor');
        $other->update(['user_id' => $otherUser->id]);

        $med = Medicine::withoutGlobalScopes()->create(['hospital_id' => $this->h->id, 'name' => 'Panadol', 'strength' => '500mg', 'sale_price' => 5]);
        MedicineBatch::withoutGlobalScopes()->create(['hospital_id' => $this->h->id, 'medicine_id' => $med->id, 'batch_no' => 'B1',
            'expiry_date' => '2027-12-31', 'qty' => 100, 'purchase_price' => 3, 'sale_price' => 5]);

        Sanctum::actingAs($this->user('receptionist'));
        $visit = $this->postJson('/api/visits', ['patient_id' => $this->patient->id, 'doctor_id' => $this->doctor->id])->assertCreated()->json();

        $rx = ['vitals' => ['bp' => '120/80', 'pulse' => '78', 'temp' => ''], 'complaint' => 'Fever 3 days', 'diagnosis' => 'Viral fever',
            'advice' => 'Rest, fluids', 'follow_up_date' => '2026-12-15', 'complete_visit' => true,
            'items' => [
                ['medicine_id' => $med->id, 'name' => 'Panadol 500mg', 'dose' => '1+1+1', 'days' => 5, 'instructions' => 'After meal', 'qty' => 15],
                ['name' => 'ORS sachet', 'dose' => 'SOS', 'days' => 3],
            ]];
        // receptionist cannot write; the other doctor cannot write
        $this->putJson("/api/visits/{$visit['id']}/prescription", $rx)->assertForbidden();
        Sanctum::actingAs($otherUser);
        $this->putJson("/api/visits/{$visit['id']}/prescription", $rx)->assertForbidden();

        Sanctum::actingAs($docUser);
        $this->getJson('/api/prescriptions/medicines?q=pana')->assertJsonPath('0.stock', 100)->assertJsonPath('0.medicine_id', $med->id);
        $saved = $this->putJson("/api/visits/{$visit['id']}/prescription", $rx)->assertOk()
            ->assertJsonPath('rx_no', 'RX-2612-00001')
            ->assertJsonPath('vitals', ['bp' => '120/80', 'pulse' => '78'])
            ->assertJsonCount(2, 'items')->json();
        $this->assertSame('completed', $this->getJson("/api/visits/{$visit['id']}")->json('status'));
        // saving again updates the same prescription
        $this->putJson("/api/visits/{$visit['id']}/prescription", array_merge($rx, ['diagnosis' => 'Viral fever (URTI)']))->assertJsonPath('id', $saved['id']);
        $this->getJson("/api/visits/{$visit['id']}/prescription")->assertJsonPath('can_edit', true)->assertJsonPath('prescription.diagnosis', 'Viral fever (URTI)');
        // free-text medicine names are suggested next time
        $this->getJson('/api/prescriptions/medicines?q=ORS')->assertJsonPath('0.name', 'ORS sachet');

        // store sees it as pending and sells from it
        Sanctum::actingAs($this->user('pharmacist'));
        $this->getJson('/api/pharmacy/prescriptions?pending=1')->assertJsonCount(1)->assertJsonPath('0.rx_no', 'RX-2612-00001');
        $this->postJson('/api/pharmacy/sales', ['patient_id' => $this->patient->id, 'prescription_id' => $saved['id'],
            'items' => [['medicine_id' => $med->id, 'qty' => 15]]])->assertCreated()->assertJsonPath('doctor.id', $this->doctor->id);
        $this->getJson('/api/pharmacy/prescriptions?pending=1')->assertJsonCount(0);

        Sanctum::actingAs($docUser);
        $this->putJson("/api/visits/{$visit['id']}/prescription", $rx)->assertStatus(422);
    }

    public function test_panel_billing_cancel_payment_and_reports(): void
    {
        Sanctum::actingAs($this->admin);
        $panel = $this->postJson('/api/panels', ['name' => 'PTCL', 'type' => 'company', 'discount_percent' => 10, 'credit_limit' => 50000])->assertCreated()->json();
        $this->putJson("/api/patients/{$this->patient->id}", ['name' => 'Bilal', 'panel_id' => $panel['id'], 'panel_member_no' => 'EMP-77'])
            ->assertJsonPath('panel.name', 'PTCL');

        // a patient without a panel cannot be billed to one
        $walk = Patient::withoutGlobalScopes()->create(['hospital_id' => $this->h->id, 'mr_no' => 'H1-2', 'name' => 'Walk']);
        $this->postJson('/api/visits', ['patient_id' => $walk->id, 'doctor_id' => $this->doctor->id, 'bill_to_panel' => true])
            ->assertStatus(422)->assertJsonValidationErrors('bill_to_panel');

        // OPD 1000 - 10% panel discount = 900, nothing paid, all to the panel
        $v = $this->postJson('/api/visits', ['patient_id' => $this->patient->id, 'doctor_id' => $this->doctor->id, 'bill_to_panel' => true])
            ->assertCreated()->assertJsonPath('net_amount', '900.00')->assertJsonPath('paid_amount', '0.00')->assertJsonPath('panel.name', 'PTCL')->json();
        $this->assertEquals(0, $this->getJson("/api/patients/{$this->patient->id}")->json('balance'));
        $this->assertEquals(900, $this->getJson('/api/panels')->json('0.balance'));

        // lab on panel
        $test = LabTest::withoutGlobalScopes()->create(['hospital_id' => $this->h->id, 'name' => 'CBC', 'price' => 600]);
        $order = $this->postJson('/api/lab/orders', ['patient_id' => $this->patient->id, 'test_ids' => [$test->id], 'bill_to_panel' => true])
            ->assertCreated()->assertJsonPath('net_amount', '540.00')->json();
        $this->assertEquals(1440, $this->getJson("/api/panels/{$panel['id']}")->json('balance'));

        // cancelling the token takes it off the panel and leaves the patient at zero
        $this->patchJson("/api/visits/{$v['id']}/status", ['status' => 'cancelled', 'reason' => 'x'])->assertOk();
        $this->assertEquals(540, $this->getJson("/api/panels/{$panel['id']}")->json('balance'));
        $this->assertEquals(0, $this->getJson("/api/patients/{$this->patient->id}")->json('balance'));

        // panel pays 500 by cheque and deducts 40
        $this->postJson("/api/panels/{$panel['id']}/payments", ['amount' => 500, 'payment_method' => 'bank'])->assertStatus(422);
        $this->postJson("/api/panels/{$panel['id']}/payments", ['amount' => 500, 'writeoff' => 40, 'payment_method' => 'bank', 'reference_no' => 'CHQ-1'])
            ->assertJsonPath('balance', 0);
        $st = $this->getJson("/api/panels/{$panel['id']}/statement?from=2026-12-01&to=2026-12-31")->assertOk()->json();
        $this->assertEquals(1440, $st['billed']);
        $this->assertEquals(900, $st['reversed']);
        $this->assertEquals(500, $st['received']);
        $this->assertEquals(40, $st['written_off']);
        $this->assertEquals(0, $st['closing']);
        $this->assertSame('PTCL', $order['panel']['name']);

        // the cheque is in the cash book; the deduction reduces income
        $cash = $this->getJson('/api/reports/daily-cash?from=2026-12-10&to=2026-12-10')->json();
        $this->assertEquals(500, $cash['by_module']['panel']);
        $pl = $this->getJson('/api/finance/profit-loss?from=2026-12-01&to=2026-12-31')->json('income');
        $this->assertEquals(-40, $pl['panel_deductions']);
        $this->assertEquals(540 - 40, $pl['total']);
    }

    public function test_ipd_admission_charges_transfer_discharge_and_refund(): void
    {
        Sanctum::actingAs($this->admin);
        $ward = $this->postJson('/api/ipd/wards', ['name' => 'General', 'type' => 'general'])->assertCreated()->json();
        $pvt = $this->postJson('/api/ipd/wards', ['name' => 'Private', 'type' => 'private'])->assertCreated()->json();
        $this->postJson('/api/ipd/beds', ['ward_id' => $ward['id'], 'prefix' => 'G-', 'count' => 3, 'daily_rate' => 1500])->assertCreated();
        $this->postJson('/api/ipd/beds', ['ward_id' => $pvt['id'], 'bed_no' => 'P-1', 'daily_rate' => 4000])->assertCreated();
        $board = $this->getJson('/api/ipd/board')->assertJsonPath('stats.beds', 4)->json();
        $g1 = collect($board['wards'])->firstWhere('name', 'General')['beds'][0];
        $p1 = collect($board['wards'])->firstWhere('name', 'Private')['beds'][0];

        Sanctum::actingAs($this->user('receptionist'));
        $adm = $this->postJson('/api/ipd/admissions', ['patient_id' => $this->patient->id, 'bed_id' => $g1['id'], 'doctor_id' => $this->doctor->id,
            'admission_fee' => 1000, 'deposit' => 10000, 'reason' => 'Dengue'])->assertCreated()->json();
        $this->assertSame('ADM-2612-0001', $adm['admission_no']);
        // same patient twice / occupied bed
        $this->postJson('/api/ipd/admissions', ['patient_id' => $this->patient->id, 'bed_id' => $g1['id']])->assertStatus(422);

        $this->postJson("/api/ipd/admissions/{$adm['id']}/charges", ['category' => 'doctor_visit', 'description' => 'Consultant round', 'qty' => 2, 'rate' => 1500])
            ->assertOk()->assertJsonPath('bill.charges_total', 4000);

        // next day moved to private room; two days later discharged
        Carbon::setTestNow('2026-12-11 09:00:00');
        $this->postJson("/api/ipd/admissions/{$adm['id']}/transfer", ['bed_id' => $p1['id']])->assertOk()->assertJsonPath('admission.bed.bed_no', 'P-1');
        Carbon::setTestNow('2026-12-13 12:00:00');
        $running = $this->getJson("/api/ipd/admissions/{$adm['id']}")->json('bill');
        // 3 days total: 1 general (10th) + 2 private (11th, 12th → 13th)
        $this->assertSame(3, $running['days']);
        $this->assertEquals(1500 + 2 * 4000, $running['bed_accrued']);

        // receptionist cannot give discount
        $this->postJson("/api/ipd/admissions/{$adm['id']}/discharge", ['discharge_type' => 'normal', 'discount' => 500])->assertForbidden();
        $done = $this->postJson("/api/ipd/admissions/{$adm['id']}/discharge", ['discharge_type' => 'normal', 'final_diagnosis' => 'Dengue fever',
            'discharge_advice' => 'Plenty of fluids'])->assertOk()->json();
        $this->assertSame('discharged', $done['admission']['status']);
        // 1000 fee + 3000 rounds + 9500 bed = 13500; 10000 deposit → 3500 due
        $this->assertEquals(13500, $done['bill']['net']);
        $this->assertEquals(3500, $done['bill']['balance']);
        $this->assertSame('available', \App\Models\Bed::withoutGlobalScopes()->find($p1['id'])->status);

        $this->postJson("/api/ipd/admissions/{$adm['id']}/payments", ['amount' => 4000, 'payment_method' => 'cash'])->assertStatus(422);
        $this->postJson("/api/ipd/admissions/{$adm['id']}/payments", ['amount' => 3500, 'payment_method' => 'cash'])->assertOk()->assertJsonPath('bill.balance', 0);
        $this->assertEquals(0, $this->getJson("/api/patients/{$this->patient->id}")->json('balance'));

        // income shows under IPD
        Sanctum::actingAs($this->admin);
        $this->assertEquals(13500, $this->getJson('/api/finance/profit-loss?from=2026-12-01&to=2026-12-31')->json('income.ipd'));

        // a short stay with a big deposit gets the rest back
        $p2 = Patient::withoutGlobalScopes()->create(['hospital_id' => $this->h->id, 'mr_no' => 'H1-3', 'name' => 'Sara']);
        $a2 = $this->postJson('/api/ipd/admissions', ['patient_id' => $p2->id, 'bed_id' => $g1['id'], 'deposit' => 5000])->assertCreated()->json();
        $d2 = $this->postJson("/api/ipd/admissions/{$a2['id']}/discharge", ['discharge_type' => 'dor'])->assertOk()->json('bill');
        $this->assertEquals(1500, $d2['net']);
        $this->assertEquals(3500, $d2['refunded']);
        $this->assertEquals(0, $d2['balance']);
    }

    public function test_online_lab_report_shows_verified_results_only(): void
    {
        Sanctum::actingAs($this->admin);
        $this->postJson('/api/lab/tests/import-defaults')->assertOk();
        $cbc = LabTest::withoutGlobalScopes()->where('hospital_id', $this->h->id)->where('code', 'CBC')->firstOrFail();
        $order = $this->postJson('/api/lab/orders', ['patient_id' => $this->patient->id, 'test_ids' => [$cbc->id]])->assertCreated()->json();
        $token = $order['public_token'];
        $this->assertSame(32, strlen($token));

        $this->app['auth']->forgetGuards();
        Tenant::set(null);
        $this->getJson('/api/public/lab-report/'.str_repeat('x', 32))->assertNotFound();
        $this->getJson("/api/public/lab-report/{$token}")->assertOk()->assertJsonCount(0, 'items')->assertJsonPath('pending.0', $cbc->name)
            ->assertJsonPath('order.patient.name', 'Bilal')->assertJsonMissingPath('order.patient.phone');

        Sanctum::actingAs($this->admin);
        $item = $this->getJson("/api/lab/orders/{$order['id']}")->json('items.0');
        $param = $item['test']['parameters'][0]['id'];
        $this->putJson("/api/lab/orders/{$order['id']}/items/{$item['id']}/results", ['values' => [$param => '13'], 'verify' => true])->assertOk();

        $this->app['auth']->forgetGuards();
        Tenant::set(null);
        $this->getJson("/api/public/lab-report/{$token}")->assertJsonCount(1, 'items')->assertJsonPath('items.0.test_name', $cbc->name);
    }

    public function test_settings_activity_log_and_password_change(): void
    {
        $this->postJson('/api/auth/login', ['email' => $this->admin->email, 'password' => 'secret123'])->assertOk();
        $this->postJson('/api/auth/login', ['email' => $this->admin->email, 'password' => 'wrong'])->assertStatus(422);

        Sanctum::actingAs($this->admin);
        $this->putJson('/api/settings', ['slip_language' => 'both', 'idle_minutes' => 15, 'slip_footer' => 'Allah shifa de', 'phone' => '042-1'])
            ->assertOk()->assertJsonPath('slip_language', 'both');
        $this->getJson('/api/auth/me')->assertJsonPath('hospital.settings.slip_language', 'both')->assertJsonPath('hospital.settings.idle_minutes', 15)
            ->assertJsonPath('hospital.phone', '042-1');

        $log = $this->getJson('/api/activity?from=2026-12-10&to=2026-12-10')->assertOk()->json();
        $actions = collect($log['logs']['data'])->pluck('action');
        $this->assertTrue($actions->contains('auth.login'));
        $this->assertTrue($actions->contains('auth.failed_login'));
        $this->assertTrue($actions->contains('settings.updated'));

        Sanctum::actingAs($this->user('receptionist'));
        $this->getJson('/api/activity')->assertForbidden();
        $this->putJson('/api/settings', ['slip_language' => 'ur', 'idle_minutes' => 0])->assertForbidden();

        // analytics for admin
        Sanctum::actingAs($this->admin);
        $this->getJson('/api/dashboard/analytics')->assertOk()->assertJsonCount(6, 'income')->assertJsonCount(30, 'daily');
    }
}
