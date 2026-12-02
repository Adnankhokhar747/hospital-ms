<?php

namespace Tests\Feature;

use App\Models\Hospital;
use App\Models\Inquiry;
use App\Models\Plan;
use App\Models\PlatformSetting;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\RateLimiter;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/** Public website, demo-request form (spam guards), leads in the platform panel, security hardening. */
class PublicSiteTest extends TestCase
{
    use RefreshDatabase;

    protected function form(array $over = []): array
    {
        return array_merge(['name' => 'Dr. Kashif', 'hospital_name' => 'Kashif Clinic', 'city' => 'Multan', 'phone' => '0300-1234567',
            'email' => 'k@clinic.test', 'size' => 'small', 'deployment' => 'cloud', 'modules' => ['opd', 'laboratory'],
            'message' => 'Need a demo', 'elapsed_ms' => 9000], $over);
    }

    protected function setUp(): void
    {
        parent::setUp();
        RateLimiter::clear('inquiry:127.0.0.1');
        RateLimiter::clear('inquiry:10.1.1.1');
    }

    public function test_site_shows_company_modules_and_active_plans_only(): void
    {
        PlatformSetting::create(['key' => 'company_name', 'value' => 'MedSoft']);
        PlatformSetting::create(['key' => 'bank_details', 'value' => 'SECRET IBAN']);
        PlatformSetting::create(['key' => 'show_prices', 'value' => '1']);
        Plan::create(['name' => 'Basic', 'price' => 5000, 'billing_months' => 1, 'modules' => ['opd'], 'is_active' => true]);
        Plan::create(['name' => 'Old', 'price' => 1, 'billing_months' => 1, 'modules' => ['opd'], 'is_active' => false]);

        $res = $this->getJson('/api/public/site')->assertOk()
            ->assertJsonPath('company.company_name', 'MedSoft')->assertJsonCount(1, 'plans')->assertJsonPath('plans.0.name', 'Basic');
        $this->assertStringNotContainsString('SECRET', $res->getContent()); // bank / tax details are not public
        $res->assertHeader('X-Frame-Options', 'DENY')->assertHeader('X-Content-Type-Options', 'nosniff');
        $this->assertStringContainsString("frame-ancestors 'none'", $res->headers->get('Content-Security-Policy'));

        PlatformSetting::whereKey('show_prices')->update(['value' => '0']);
        $this->getJson('/api/public/site')->assertJsonPath('show_prices', false)->assertJsonCount(0, 'plans');
    }

    public function test_inquiry_is_saved_cleaned_and_validated(): void
    {
        $this->postJson('/api/public/inquiries', $this->form(['name' => '<script>alert(1)</script>Dr. Kashif']))->assertOk();
        $lead = Inquiry::first();
        $this->assertSame('alert(1)Dr. Kashif', $lead->name);
        $this->assertSame(['opd', 'laboratory'], $lead->modules);
        $this->assertSame('new', $lead->status);

        $this->postJson('/api/public/inquiries', $this->form(['phone' => 'call me', 'modules' => ['hack']]))
            ->assertStatus(422)->assertJsonValidationErrors(['phone', 'modules.0']);
    }

    public function test_browsing_the_site_does_not_use_up_the_form_limit(): void
    {
        for ($i = 0; $i < 5; $i++) {
            $this->getJson('/api/public/site')->assertOk();
        }
        $this->postJson('/api/public/inquiries', $this->form())->assertOk();
        $this->assertSame(1, Inquiry::count());
    }

    public function test_bots_and_flooding_are_ignored(): void
    {
        $this->postJson('/api/public/inquiries', $this->form(['website' => 'http://spam.test']))->assertOk(); // honeypot
        $this->postJson('/api/public/inquiries', $this->form(['elapsed_ms' => 500]))->assertOk();              // too fast
        $this->assertSame(0, Inquiry::count());

        // another network (the route allows 3 requests a minute per IP)
        $other = fn () => $this->withServerVariables(['REMOTE_ADDR' => '10.1.1.1']);
        $other()->postJson('/api/public/inquiries', $this->form())->assertOk();
        $other()->postJson('/api/public/inquiries', $this->form())->assertOk(); // same phone again within 10 min
        $this->assertSame(1, Inquiry::count());
        $other()->postJson('/api/public/inquiries', $this->form())->assertOk();
        $other()->postJson('/api/public/inquiries', $this->form())->assertStatus(429); // burst limit
    }

    public function test_platform_manages_leads_and_converts_to_hospital(): void
    {
        $this->postJson('/api/public/inquiries', $this->form())->assertOk();
        $lead = Inquiry::first();

        // hospital users cannot see leads
        $h = Hospital::create(['name' => 'H', 'code' => 'H1', 'status' => 'active', 'modules' => ['opd']]);
        Sanctum::actingAs(User::create(['name' => 'A', 'email' => 'a@h.test', 'password' => 'secret123', 'role' => 'hospital_admin', 'hospital_id' => $h->id]));
        $this->getJson('/api/platform/inquiries')->assertForbidden();

        Sanctum::actingAs(User::create(['name' => 'SA', 'email' => 'sa@x.test', 'password' => 'secret123', 'role' => 'super_admin']));
        $this->getJson('/api/platform/inquiries/pending')->assertJsonPath('new', 1);
        $this->getJson('/api/platform/inquiries?status=new')->assertOk()->assertJsonPath('inquiries.data.0.hospital_name', 'Kashif Clinic');
        $this->patchJson("/api/platform/inquiries/{$lead->id}", ['status' => 'demo', 'notes' => 'Demo on Monday'])->assertOk()->assertJsonPath('status', 'demo');
        $this->patchJson("/api/platform/inquiries/{$lead->id}", ['status' => 'bogus'])->assertStatus(422);

        $this->postJson('/api/platform/hospitals', ['name' => 'Kashif Clinic', 'code' => 'KASHIF', 'modules' => ['opd'], 'inquiry_id' => $lead->id,
            'admin_name' => 'Dr. Kashif', 'admin_email' => 'k@clinic.test', 'admin_password' => 'secret123'])->assertCreated();
        $lead->refresh();
        $this->assertSame('converted', $lead->status);
        $this->assertSame('KASHIF', $lead->hospital->code);
    }

    public function test_account_locks_after_five_wrong_passwords(): void
    {
        RateLimiter::clear('login:x@h.test');
        $h = Hospital::create(['name' => 'H', 'code' => 'H1', 'status' => 'active', 'modules' => ['opd']]);
        User::create(['name' => 'X', 'email' => 'x@h.test', 'password' => 'secret123', 'role' => 'hospital_admin', 'hospital_id' => $h->id]);
        for ($i = 0; $i < 5; $i++) {
            $this->withServerVariables(['REMOTE_ADDR' => "10.0.0.$i"])->postJson('/api/auth/login', ['email' => 'x@h.test', 'password' => 'wrong'])->assertStatus(422);
        }
        // right password from yet another IP is still refused while locked
        $this->withServerVariables(['REMOTE_ADDR' => '10.0.0.99'])->postJson('/api/auth/login', ['email' => 'x@h.test', 'password' => 'secret123'])
            ->assertStatus(422)->assertJsonFragment(['email' => [ 'Too many wrong passwords. This account is locked for 15 minute(s).']]);
        RateLimiter::clear('login:x@h.test');
        $this->postJson('/api/auth/login', ['email' => 'x@h.test', 'password' => 'secret123'])->assertOk()->assertHeader('Cache-Control', 'no-store, private');
    }

    public function test_api_refuses_other_websites(): void
    {
        $this->withHeaders(['Origin' => 'https://evil.test'])->getJson('/api/public/site')->assertOk()->assertHeaderMissing('Access-Control-Allow-Origin');
    }
}
