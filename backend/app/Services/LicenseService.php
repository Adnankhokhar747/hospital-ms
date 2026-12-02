<?php

namespace App\Services;

use App\Models\Hospital;
use App\Support\Tenant;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Offline (LAN) installs run on a hospital's own computer without the cloud platform.
 * What they may use (modules, limits, expiry) comes from a license key signed by the software
 * provider with an RSA private key; the install only holds the public key, so it can check a key
 * but cannot make one.
 *
 * Key format:  HMS1.<base64url(json payload)>.<base64url(RSA-SHA256 signature)>
 * Payload:     { v, id, hospital: {code, name}, modules[], limits{doctors,patients,employees,users},
 *                issued, expires (Y-m-d), install_id (optional: locks the key to one server PC) }
 */
class LicenseService
{
    public const PREFIX = 'HMS1';

    protected ?array $cached = null;

    public static function offline(): bool
    {
        return config('hms.mode') === 'offline';
    }

    // ------------------------------------------------------------------ files

    public function dataPath(string $file = ''): string
    {
        $dir = config('hms.data_path') ?: storage_path('app/private');
        File::ensureDirectoryExists($dir);

        return rtrim($dir, '\\/').($file ? DIRECTORY_SEPARATOR.$file : '');
    }

    /** Random id made once per installation; a license can be locked to it. */
    public function installId(): string
    {
        $file = $this->dataPath('install-id');
        if (! is_file($file)) {
            $raw = strtoupper(Str::random(16));
            File::put($file, implode('-', str_split(preg_replace('/[^A-Z0-9]/', '7', $raw), 4)));
        }

        return trim(File::get($file));
    }

    public function publicKey(): string
    {
        return File::get(config('hms.license.public_key'));
    }

    public function hasPrivateKey(): bool
    {
        return is_file(config('hms.license.private_key'));
    }

    // ------------------------------------------------------------------ issue (provider side)

    /** Create a new key pair. The private key stays with the provider; the public key ships with the app. */
    public function generateKeys(): void
    {
        $cfg = ['private_key_bits' => 2048, 'private_key_type' => OPENSSL_KEYTYPE_RSA];
        $key = @openssl_pkey_new($cfg);
        if (! $key) {
            // Windows PHP often has no openssl.cnf; a minimal one is enough for key generation
            $cnf = tempnam(sys_get_temp_dir(), 'ossl');
            file_put_contents($cnf, "[req]\ndistinguished_name = dn\n[dn]\n");
            $cfg['config'] = $cnf;
            $key = openssl_pkey_new($cfg);
        }
        if (! $key || ! openssl_pkey_export($key, $private, null, $cfg)) {
            throw new \RuntimeException('Could not create the key pair: '.openssl_error_string());
        }
        if (isset($cnf)) {
            @unlink($cnf);
        }
        $public = openssl_pkey_get_details($key)['key'];
        File::ensureDirectoryExists(dirname(config('hms.license.private_key')));
        File::put(config('hms.license.private_key'), $private);
        File::ensureDirectoryExists(dirname(config('hms.license.public_key')));
        File::put(config('hms.license.public_key'), $public);
    }

    /** Sign a license for a hospital (platform super admin → "Offline license"). */
    public function issue(Hospital $hospital, string $expires, ?string $installId = null): string
    {
        if (! $this->hasPrivateKey()) {
            throw ValidationException::withMessages(['expires' => 'License signing key is not set up on this server. Run: php artisan hms:license-keys']);
        }
        $payload = [
            'v' => 1,
            'id' => (string) Str::ulid(),
            'hospital' => ['code' => $hospital->code, 'name' => $hospital->name],
            'modules' => array_values($hospital->modules ?? []),
            'limits' => [
                'doctors' => $hospital->max_doctors, 'patients' => $hospital->max_patients,
                'employees' => $hospital->max_employees, 'users' => $hospital->max_users,
            ],
            'issued' => today()->toDateString(),
            'expires' => Carbon::parse($expires)->toDateString(),
            'install_id' => $installId ? strtoupper(trim($installId)) : null,
        ];
        $body = $this->b64(json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
        openssl_sign(self::PREFIX.'.'.$body, $sig, File::get(config('hms.license.private_key')), OPENSSL_ALGO_SHA256);

        return self::PREFIX.'.'.$body.'.'.$this->b64($sig);
    }

    // ------------------------------------------------------------------ verify (install side)

    /** Check a key's signature and that it belongs to this computer. Returns the payload. */
    public function decode(string $key): array
    {
        $key = preg_replace('/\s+/', '', $key);
        $parts = explode('.', $key);
        $fail = fn (string $m) => throw ValidationException::withMessages(['license' => $m]);
        if (count($parts) !== 3 || $parts[0] !== self::PREFIX) {
            $fail('This is not a valid license key. Copy the whole key exactly as received.');
        }
        $sig = $this->unb64($parts[2]);
        if ($sig === false || openssl_verify($parts[0].'.'.$parts[1], $sig, $this->publicKey(), OPENSSL_ALGO_SHA256) !== 1) {
            $fail('License key is damaged or not issued by the software provider.');
        }
        $data = json_decode((string) $this->unb64($parts[1]), true);
        if (! is_array($data) || empty($data['hospital']['code']) || empty($data['expires'])) {
            $fail('License key is damaged.');
        }
        if (! empty($data['install_id']) && strtoupper($data['install_id']) !== $this->installId()) {
            $fail("This license is for another computer (Install ID {$data['install_id']}). This server's Install ID is {$this->installId()}.");
        }

        return $data;
    }

    /** Installed license payload, or null. */
    public function current(): ?array
    {
        if ($this->cached !== null) {
            return $this->cached ?: null;
        }
        $file = $this->dataPath('license.key');
        try {
            $this->cached = is_file($file) ? $this->decode(File::get($file)) : [];
        } catch (ValidationException) {
            $this->cached = [];
        }

        return $this->cached ?: null;
    }

    /**
     * valid | grace (expired, still working for a few days) | expired | missing | clock (PC date moved back).
     */
    public function status(): array
    {
        $lic = $this->current();
        $installId = $this->installId();
        if (! $lic) {
            return ['status' => 'missing', 'install_id' => $installId, 'license' => null, 'days_left' => null,
                'message' => 'No license installed. Enter the license key from your software provider.'];
        }
        $expires = Carbon::parse($lic['expires'])->endOfDay();
        $grace = (int) config('hms.license.grace_days', 7);
        $daysLeft = (int) floor(now()->diffInDays($expires, false));
        $out = ['install_id' => $installId, 'license' => $this->summary($lic), 'days_left' => $daysLeft];

        if ($this->clockMovedBack()) {
            return $out + ['status' => 'clock', 'message' => 'The computer date is wrong (it was moved back). Correct the date and time of the server PC.'];
        }
        if (! $expires->isPast()) {
            return $out + ['status' => 'valid', 'message' => null];
        }
        if ($expires->copy()->addDays($grace)->isFuture()) {
            return $out + ['status' => 'grace', 'message' => "License expired on {$lic['expires']}. The system will stop in "
                .(int) ceil(now()->diffInHours($expires->copy()->addDays($grace)) / 24).' day(s). Please renew.'];
        }

        return $out + ['status' => 'expired', 'message' => "License expired on {$lic['expires']}. Enter a new license key from your software provider."];
    }

    public function usable(): bool
    {
        return in_array($this->status()['status'], ['valid', 'grace'], true);
    }

    public function summary(array $lic): array
    {
        return [
            'id' => $lic['id'] ?? null, 'hospital' => $lic['hospital'], 'modules' => $lic['modules'] ?? [],
            'limits' => $lic['limits'] ?? [], 'issued' => $lic['issued'] ?? null, 'expires' => $lic['expires'],
            'install_id' => $lic['install_id'] ?? null,
        ];
    }

    /**
     * Remember the latest date/time seen. If the PC clock is later found more than 2 days behind it,
     * someone moved the date back to stretch the license.
     */
    protected function clockMovedBack(): bool
    {
        $file = $this->dataPath('clock');
        $last = is_file($file) ? (int) File::get($file) : 0;
        $now = now()->getTimestamp();
        if ($last && $now < $last - 2 * 86400) {
            return true;
        }
        if ($now > $last + 3600) {
            File::put($file, (string) $now);
        }

        return false;
    }

    // ------------------------------------------------------------------ apply

    /** Save a key and copy its modules / limits / expiry onto the hospital. */
    public function install(string $key): array
    {
        $lic = $this->decode($key);
        $hospital = Hospital::first();
        if ($hospital && strcasecmp($hospital->code, $lic['hospital']['code']) !== 0) {
            throw ValidationException::withMessages(['license' => "This license is for hospital code {$lic['hospital']['code']}, but this installation is {$hospital->code}."]);
        }
        // a renewal must not be older than the installed key
        $old = $this->current();
        if ($old && $hospital && Carbon::parse($lic['expires'])->lt(Carbon::parse($old['expires']))) {
            throw ValidationException::withMessages(['license' => "This key expires on {$lic['expires']}, before the installed one ({$old['expires']})."]);
        }
        File::put($this->dataPath('license.key'), preg_replace('/\s+/', '', $key));
        File::delete($this->dataPath('clock'));
        $this->cached = null;
        if ($hospital) {
            $this->sync($hospital);
        }

        return $lic;
    }

    /** First run: install the key, create the hospital, its admin login and the standard lists. */
    public function activate(string $key, array $admin): Hospital
    {
        abort_if(Hospital::exists(), 422, 'This installation is already activated.');
        $lic = $this->install($key);

        return DB::transaction(function () use ($lic, $admin) {
            $hospital = Hospital::create(['name' => $lic['hospital']['name'], 'code' => $lic['hospital']['code'], 'status' => 'active',
                'subscription_started_at' => today()->toDateString()] + $this->fields($lic));
            $hospital->users()->create(['name' => $admin['name'], 'email' => $admin['email'], 'password' => $admin['password'], 'role' => 'hospital_admin']);
            Tenant::set($hospital);
            app(LabService::class)->importDefaults();
            app(HrmService::class)->importDefaults();
            app(FinanceService::class)->importDefaultCategories();
            app(AssetService::class)->importDefaults();
            Tenant::set(null);

            return $hospital;
        });
    }

    /** Keep the hospital row equal to the license (an edited database cannot unlock modules or limits). */
    public function sync(Hospital $hospital): void
    {
        $lic = $this->current();
        if (! $lic || strcasecmp($hospital->code, $lic['hospital']['code']) !== 0) {
            return;
        }
        $want = $this->fields($lic);
        $have = [
            'modules' => array_values($hospital->modules ?? []), 'max_doctors' => $hospital->max_doctors, 'max_patients' => $hospital->max_patients,
            'max_employees' => $hospital->max_employees, 'max_users' => $hospital->max_users,
            'subscription_expires_at' => $hospital->subscription_expires_at?->toDateString(), 'status' => $hospital->status,
        ];
        if ($want + ['status' => 'active'] != $have) {
            $hospital->forceFill($want + ['status' => 'active'])->save();
        }
    }

    protected function fields(array $lic): array
    {
        $known = array_keys(config('hms.modules'));
        $l = $lic['limits'] ?? [];

        return [
            'modules' => array_values(array_intersect($lic['modules'] ?? [], $known)),
            'max_doctors' => $l['doctors'] ?? null, 'max_patients' => $l['patients'] ?? null,
            'max_employees' => $l['employees'] ?? null, 'max_users' => $l['users'] ?? null,
            'subscription_expires_at' => $lic['expires'],
        ];
    }

    protected function b64(string $s): string
    {
        return rtrim(strtr(base64_encode($s), '+/', '-_'), '=');
    }

    protected function unb64(string $s): string|false
    {
        return base64_decode(strtr($s, '-_', '+/'), true);
    }
}
