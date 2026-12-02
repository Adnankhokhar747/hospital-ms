<?php

namespace App\Http\Controllers;

use App\Models\AuditLog;
use App\Models\Hospital;
use App\Models\User;
use App\Services\LicenseService;
use Illuminate\Http\Request;

/**
 * Offline installs: license status, first-run activation and renewal. These work without login,
 * because an expired install cannot log in — a key is accepted only if the provider signed it.
 */
class LicenseController extends Controller
{
    public function __construct(protected LicenseService $license) {}

    public function status()
    {
        if (! LicenseService::offline()) {
            return ['mode' => 'cloud'];
        }
        $hospital = Hospital::first();

        return ['mode' => 'offline', 'activated' => (bool) $hospital, 'hospital' => $hospital?->only(['name', 'code'])]
            + $this->license->status();
    }

    public function activate(Request $request)
    {
        abort_unless(LicenseService::offline(), 404);
        $data = $request->validate([
            'license' => ['required', 'string', 'max:5000'],
            'admin_name' => ['required', 'string', 'max:120'],
            'admin_email' => ['required', 'email', 'unique:users,email'],
            'admin_password' => ['required', 'string', 'min:8', 'confirmed'],
        ]);
        $hospital = $this->license->activate($data['license'], ['name' => $data['admin_name'], 'email' => $data['admin_email'], 'password' => $data['admin_password']]);
        AuditLog::create(['hospital_id' => $hospital->id, 'user_id' => User::where('email', $data['admin_email'])->value('id'),
            'action' => 'license.activated', 'data' => ['expires' => $this->license->current()['expires'] ?? null]]);

        return $this->status();
    }

    public function renew(Request $request)
    {
        abort_unless(LicenseService::offline(), 404);
        abort_unless(Hospital::exists(), 422, 'Activate this installation first.');
        $data = $request->validate(['license' => ['required', 'string', 'max:5000']]);
        $lic = $this->license->install($data['license']);
        AuditLog::create(['hospital_id' => Hospital::value('id'), 'user_id' => $request->user('sanctum')?->id,
            'action' => 'license.renewed', 'data' => ['expires' => $lic['expires'], 'ip' => $request->ip()]]);

        return $this->status();
    }
}
