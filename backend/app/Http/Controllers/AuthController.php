<?php

namespace App\Http\Controllers;

use App\Models\AuditLog;
use App\Models\User;
use App\Services\LicenseService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Validation\ValidationException;

class AuthController extends Controller
{
    public function login(Request $request)
    {
        $data = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
        ]);

        $lockKey = 'login:'.mb_strtolower($data['email']);
        if (RateLimiter::tooManyAttempts($lockKey, 5)) {
            $mins = (int) ceil(RateLimiter::availableIn($lockKey) / 60);
            throw ValidationException::withMessages(['email' => "Too many wrong passwords. This account is locked for {$mins} minute(s)."]);
        }

        $user = User::with('hospital')->where('email', $data['email'])->first();

        if (! $user || ! Hash::check($data['password'], $user->password)) {
            RateLimiter::hit($lockKey, 900);
            if ($user) {
                AuditLog::create(['hospital_id' => $user->hospital_id, 'user_id' => $user->id, 'action' => 'auth.failed_login', 'data' => ['ip' => $request->ip()]]);
            }
            throw ValidationException::withMessages(['email' => 'Email or password is wrong.']);
        }
        if (! $user->is_active) {
            throw ValidationException::withMessages(['email' => 'Your account is disabled.']);
        }
        if (LicenseService::offline()) {
            $license = app(LicenseService::class);
            if (! $user->hospital) {
                throw ValidationException::withMessages(['email' => 'The platform panel is not available on an offline installation.']);
            }
            $license->sync($user->hospital);
            $state = $license->status();
            if (! in_array($state['status'], ['valid', 'grace'], true)) {
                throw ValidationException::withMessages(['email' => $state['message']]);
            }
            $user->hospital->refresh();
        }
        if ($user->hospital && ! $user->hospital->isActive()) {
            $h = $user->hospital;
            if ($h->status !== 'active') {
                throw ValidationException::withMessages(['email' => 'Hospital account is suspended. Contact the software provider.']);
            }
            // expired: tell them what is due and where to pay
            $open = \App\Models\PlatformInvoice::where('hospital_id', $h->id)->whereIn('status', ['unpaid', 'partial'])->orderBy('due_date')->get();
            $pay = \App\Models\PlatformSetting::values();
            $msg = "Subscription expired on {$h->subscription_expires_at->toDateString()}.";
            if ($open->isNotEmpty()) {
                $msg .= ' Pending: '.$open->map(fn ($i) => "{$i->invoice_no} Rs ".number_format($i->balance))->join(', ').'.';
            }
            $msg .= ' Please pay '.$pay['company_name'].($pay['phone'] ? " ({$pay['phone']})" : '').' to renew.';
            throw ValidationException::withMessages(['email' => $msg]);
        }

        RateLimiter::clear($lockKey);
        $token = $user->createToken('web')->plainTextToken;
        AuditLog::create(['hospital_id' => $user->hospital_id, 'user_id' => $user->id, 'action' => 'auth.login',
            'data' => ['ip' => $request->ip(), 'agent' => mb_substr((string) $request->userAgent(), 0, 120)]]);

        return ['token' => $token, 'user' => $this->profile($user)];
    }

    public function me(Request $request)
    {
        return $this->profile($request->user()->load('hospital'));
    }

    public function logout(Request $request)
    {
        $request->user()->currentAccessToken()?->delete();

        return response()->noContent();
    }

    public function changePassword(Request $request)
    {
        $data = $request->validate([
            'current_password' => ['required', 'current_password:sanctum'],
            'password' => ['required', 'string', 'min:8', 'confirmed'],
        ]);

        $request->user()->update(['password' => $data['password']]);
        // sign out every other device / browser
        $request->user()->tokens()->where('id', '!=', $request->user()->currentAccessToken()?->id)->delete();
        AuditLog::record('auth.password_changed');

        return response()->noContent();
    }

    protected function profile(User $user): array
    {
        return [
            'id' => $user->id,
            'name' => $user->name,
            'email' => $user->email,
            'role' => $user->role,
            'is_super_admin' => $user->isSuperAdmin(),
            'mode' => config('hms.mode'),
            'license' => LicenseService::offline() ? collect(app(LicenseService::class)->status())->only(['status', 'days_left', 'message'])->all() : null,
            'modules' => $user->allowedModules(),
            'hospital' => $user->hospital ? [
                'id' => $user->hospital->id,
                'name' => $user->hospital->name,
                'code' => $user->hospital->code,
                'phone' => $user->hospital->phone,
                'address' => $user->hospital->address,
                'subscription_expires_at' => $user->hospital->subscription_expires_at?->toDateString(),
                'settings' => $user->hospital->allSettings(),
            ] : null,
        ];
    }
}
