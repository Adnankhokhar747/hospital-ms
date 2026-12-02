<?php

namespace App\Http\Controllers\Hospital;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\User;
use App\Services\LimitGuard;
use App\Support\Tenant;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Hospital admin manages the staff logins of his own hospital. */
class UserController extends Controller
{
    public function index()
    {
        return User::where('hospital_id', Tenant::id())->orderBy('name')
            ->get(['id', 'name', 'email', 'phone', 'role', 'is_active', 'created_at']);
    }

    public function store(Request $request)
    {
        LimitGuard::check(Tenant::get(), 'users');
        $data = $this->validated($request);
        $data['hospital_id'] = Tenant::id();
        $user = User::create($data);
        AuditLog::record('user.created', $user, ['role' => $user->role]);

        return response()->json($user, 201);
    }

    public function update(Request $request, User $user)
    {
        $this->own($user);
        $data = $this->validated($request, $user);
        if (empty($data['password'])) {
            unset($data['password']);
        }
        if ($user->id === $request->user()->id) {
            unset($data['role'], $data['is_active']); // can't lock yourself out
        }
        $user->update($data);
        AuditLog::record('user.updated', $user, collect($user->getChanges())->except('password')->all());

        return $user;
    }

    public function destroy(Request $request, User $user)
    {
        $this->own($user);
        abort_if($user->id === $request->user()->id, 422, 'You cannot delete yourself.');
        $user->tokens()->delete();
        $user->delete();

        return response()->noContent();
    }

    protected function own(User $user): void
    {
        abort_unless($user->hospital_id === Tenant::id(), 404);
    }

    protected function validated(Request $request, ?User $user = null): array
    {
        return $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'email' => ['required', 'email', Rule::unique('users', 'email')->ignore($user?->id)],
            'phone' => ['nullable', 'string', 'max:30'],
            'role' => ['required', Rule::in(array_keys(config('hms.roles')))],
            'password' => [$user ? 'nullable' : 'required', 'string', 'min:8'],
            'is_active' => ['boolean'],
        ]);
    }
}
