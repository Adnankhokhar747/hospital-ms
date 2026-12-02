<?php

namespace Tests\Feature;

use App\Models\Hospital;
use App\Models\LabTest;
use App\Models\User;
use App\Services\LicenseService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\File;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/** Offline (LAN) install: signed license keys, activation, expiry / grace, renewal, tamper checks. */
class OfflineLicenseTest extends TestCase
{
    use RefreshDatabase;

    protected string $dir;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-12-10 10:00:00');
        $this->dir = sys_get_temp_dir().DIRECTORY_SEPARATOR.'hms-lic-'.uniqid();
        config([
            'hms.mode' => 'offline',
            'hms.data_path' => $this->dir.DIRECTORY_SEPARATOR.'data',
            'hms.license.public_key' => $this->dir.DIRECTORY_SEPARATOR.'public.pem',
            'hms.license.private_key' => $this->dir.DIRECTORY_SEPARATOR.'private.pem',
        ]);
        app(LicenseService::class)->generateKeys();
    }

    protected function tearDown(): void
    {
        File::deleteDirectory($this->dir);
        Carbon::setTestNow();
        parent::tearDown();
    }

    /** Provider side: sign a key for the hospital (the platform endpoint is tested separately). */
    protected function issue(string $expires, ?string $installId = null, array $modules = ['opd', 'laboratory']): string
    {
        $h = new Hospital(['name' => 'Al-Shifa Clinic', 'code' => 'SHIFA', 'modules' => $modules,
            'max_doctors' => 4, 'max_patients' => 1000, 'max_employees' => 10, 'max_users' => 5]);
        app()->forgetInstance(LicenseService::class);

        return app(LicenseService::class)->issue($h, $expires, $installId);
    }

    protected function activate(string $key)
    {
        return $this->postJson('/api/license/activate', ['license' => $key, 'admin_name' => 'Admin', 'admin_email' => 'admin@shifa.test',
            'admin_password' => 'secret123', 'admin_password_confirmation' => 'secret123']);
    }

    protected function login()
    {
        $this->app['auth']->forgetGuards();
        app()->forgetInstance(LicenseService::class);

        return $this->postJson('/api/auth/login', ['email' => 'admin@shifa.test', 'password' => 'secret123']);
    }

    public function test_activation_creates_hospital_admin_and_defaults_and_login_works(): void
    {
        $key = $this->issue('2027-12-31');
        $this->getJson('/api/license/status')->assertOk()->assertJsonPath('mode', 'offline')->assertJsonPath('activated', false)
            ->assertJsonPath('status', 'missing');

        $this->activate($key)->assertOk()->assertJsonPath('activated', true)->assertJsonPath('status', 'valid')
            ->assertJsonPath('license.hospital.code', 'SHIFA');
        $h = Hospital::first();
        $this->assertSame(['opd', 'laboratory'], $h->modules);
        $this->assertSame(4, $h->max_doctors);
        $this->assertSame('2027-12-31', $h->subscription_expires_at->toDateString());
        $this->assertGreaterThan(0, LabTest::withoutGlobalScopes()->where('hospital_id', $h->id)->count());

        // second activation refused
        $this->activate($key)->assertStatus(422);

        $res = $this->login()->assertOk()->assertJsonPath('user.mode', 'offline')->assertJsonPath('user.license.status', 'valid');
        $this->withToken($res->json('token'))->getJson('/api/patients')->assertOk();
    }

    public function test_bad_keys_are_rejected(): void
    {
        $key = $this->issue('2027-12-31');
        [$p, $body, $sig] = explode('.', $key);
        // change the payload (e.g. add a module) without re-signing
        $data = json_decode(base64_decode(strtr($body, '-_', '+/')), true);
        $data['modules'][] = 'pharmacy';
        $forged = $p.'.'.rtrim(strtr(base64_encode(json_encode($data)), '+/', '-_'), '=').'.'.$sig;
        $this->activate($forged)->assertStatus(422)->assertJsonValidationErrors('license');
        $this->activate('hello')->assertStatus(422);
        $this->assertFalse(Hospital::exists());

        // a key locked to another computer
        File::deleteDirectory($this->dir.DIRECTORY_SEPARATOR.'data');
        $other = $this->issue('2027-12-31', 'AAAA-BBBB-CCCC-DDDD');
        $this->activate($other)->assertStatus(422);
        // the right install id works
        $mine = $this->issue('2027-12-31', app(LicenseService::class)->installId());
        $this->activate($mine)->assertOk();
    }

    public function test_expiry_grace_lock_and_renewal(): void
    {
        $this->activate($this->issue('2026-12-20'))->assertOk();
        $token = $this->login()->json('token');

        Carbon::setTestNow('2026-12-23 10:00:00'); // expired, inside 7 day grace
        app()->forgetInstance(LicenseService::class);
        $this->getJson('/api/license/status')->assertJsonPath('status', 'grace');
        $this->withToken($token)->getJson('/api/patients')->assertOk();

        Carbon::setTestNow('2026-12-28 10:00:00'); // grace over
        app()->forgetInstance(LicenseService::class);
        $this->app['auth']->forgetGuards();
        $this->withToken($token)->getJson('/api/patients')->assertForbidden();
        $this->login()->assertStatus(422)->assertJsonValidationErrors('email');

        // renewal (no login needed); older key refused
        $renew = $this->issue('2027-12-31', null, ['opd', 'laboratory', 'pharmacy']);
        $this->postJson('/api/license/renew', ['license' => $renew])->assertOk()->assertJsonPath('status', 'valid');
        $this->assertContains('pharmacy', Hospital::first()->modules);
        $this->postJson('/api/license/renew', ['license' => $this->issue('2027-06-30')])->assertStatus(422);
        $this->login()->assertOk();
    }

    public function test_database_edits_are_undone_and_clock_rollback_is_caught(): void
    {
        $this->activate($this->issue('2027-12-31'))->assertOk();
        $token = $this->login()->json('token');
        // someone edits the SQLite file to unlock everything
        Hospital::first()->update(['modules' => array_keys(config('hms.modules')), 'max_doctors' => 999, 'subscription_expires_at' => '2099-01-01']);
        $this->withToken($token)->getJson('/api/auth/me')->assertOk();
        $this->withToken($token)->getJson('/api/patients')->assertOk();
        $h = Hospital::first();
        $this->assertSame(['opd', 'laboratory'], $h->modules);
        $this->assertSame(4, $h->max_doctors);
        $this->assertSame('2027-12-31', $h->subscription_expires_at->toDateString());

        // PC date moved back a week
        Carbon::setTestNow('2026-12-01 10:00:00');
        app()->forgetInstance(LicenseService::class);
        $this->getJson('/api/license/status')->assertJsonPath('status', 'clock');
        $this->login()->assertStatus(422);
    }

    public function test_platform_panel_is_off_in_offline_mode(): void
    {
        $this->activate($this->issue('2027-12-31'))->assertOk();
        $super = User::create(['name' => 'SA', 'email' => 'sa2@x.test', 'password' => 'secret123', 'role' => 'super_admin']);
        $this->postJson('/api/auth/login', ['email' => 'sa2@x.test', 'password' => 'secret123'])->assertStatus(422);
        Sanctum::actingAs($super);
        $this->getJson('/api/platform/hospitals')->assertNotFound();
    }

    public function test_platform_issues_a_key_that_the_install_accepts(): void
    {
        config(['hms.mode' => 'cloud']);
        $h = Hospital::create(['name' => 'Al-Shifa Clinic', 'code' => 'SHIFA', 'status' => 'active', 'modules' => ['opd'], 'max_doctors' => 2]);
        Sanctum::actingAs(User::create(['name' => 'SA', 'email' => 'sa@x.test', 'password' => 'secret123', 'role' => 'super_admin']));
        $this->postJson("/api/platform/hospitals/{$h->id}/offline-license", ['expires' => '2026-12-01'])->assertStatus(422);
        $this->postJson("/api/platform/hospitals/{$h->id}/offline-license", ['expires' => '2027-12-31', 'install_id' => 'bad'])->assertStatus(422);
        $key = $this->postJson("/api/platform/hospitals/{$h->id}/offline-license", ['expires' => '2027-12-31', 'install_id' => 'ABCD-1234-EFGH-5678'])
            ->assertOk()->assertJsonPath('file_name', 'HMS-SHIFA-license-2027-12-31.key')->json('license');
        $lic = json_decode(base64_decode(strtr(explode('.', $key)[1], '-_', '+/')), true);
        $this->assertSame(['opd'], $lic['modules']);
        $this->assertSame(2, $lic['limits']['doctors']);
        $this->assertSame('ABCD-1234-EFGH-5678', $lic['install_id']);
    }

    public function test_cloud_mode_is_unchanged(): void
    {
        config(['hms.mode' => 'cloud']);
        $this->getJson('/api/license/status')->assertExactJson(['mode' => 'cloud']);
        $this->postJson('/api/license/renew', ['license' => 'x'])->assertNotFound();
    }
}
