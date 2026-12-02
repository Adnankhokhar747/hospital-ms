<?php

namespace App\Http\Controllers;

use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

class AuthController extends Controller
{
    public function login(Request $request)
    {
        $data = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
        ]);

        $user = User::with('hospital')->where('email', $data['email'])->first();

        if (! $user || ! Hash::check($data['password'], $user->password)) {
            throw ValidationException::withMessages(['email' => 'Email or password is wrong.']);
        }
        if (! $user->is_active) {
            throw ValidationException::withMessages(['email' => 'Your account is disabled.']);
        }
        if ($user->hospital && ! $user->hospital->isActive()) {
            throw ValidationException::withMessages(['email' => 'Hospital account is suspended or subscription expired.']);
        }

        $token = $user->createToken('web')->plainTextToken;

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
            'modules' => $user->allowedModules(),
            'hospital' => $user->hospital ? [
                'id' => $user->hospital->id,
                'name' => $user->hospital->name,
                'code' => $user->hospital->code,
                'phone' => $user->hospital->phone,
                'address' => $user->hospital->address,
                'subscription_expires_at' => $user->hospital->subscription_expires_at?->toDateString(),
            ] : null,
        ];
    }
}
