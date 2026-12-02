<?php

namespace App\Http\Controllers\Platform;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Hospital;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/** Platform super admin: add hospitals, choose their modules and limits, suspend/activate. */
class HospitalController extends Controller
{
    public function meta()
    {
        return [
            'modules' => collect(config('hms.modules'))->map(fn ($label, $key) => ['key' => $key, 'label' => $label])->values(),
            'roles' => collect(config('hms.roles'))->map(fn ($label, $key) => ['key' => $key, 'label' => $label])->values(),
        ];
    }

    public function dashboard()
    {
        $hospitals = Hospital::all();

        return [
            'hospitals' => $hospitals->count(),
            'active' => $hospitals->filter->isActive()->count(),
            'suspended' => $hospitals->where('status', 'suspended')->count(),
            'expiring_soon' => $hospitals->filter(fn ($h) => $h->subscription_expires_at
                && $h->subscription_expires_at->between(today(), today()->addDays(15)))->count(),
            'users' => User::whereNotNull('hospital_id')->count(),
            'patients' => DB::table('patients')->count(),
            'visits_today' => DB::table('visits')->where('visit_date', today()->toDateString())->count(),
        ];
    }

    public function index(Request $request)
    {
        return Hospital::query()
            ->when($request->search, fn ($q, $s) => $q->where(fn ($q) => $q->where('name', 'like', "%{$s}%")->orWhere('code', 'like', "%{$s}%")))
            ->when($request->status, fn ($q, $s) => $q->where('status', $s))
            ->latest()
            ->get()
            ->map(fn (Hospital $h) => $this->present($h));
    }

    public function show(Hospital $hospital)
    {
        $admin = $hospital->users()->where('role', 'hospital_admin')->oldest()->first();

        return $this->present($hospital) + [
            'admin' => $admin?->only(['id', 'name', 'email', 'phone']),
            'users' => $hospital->users()->get(['id', 'name', 'email', 'role', 'is_active']),
        ];
    }

    public function store(Request $request)
    {
        $data = $this->validated($request);
        $data['billing_months'] ??= 1;
        $data['subscription_started_at'] = today()->toDateString();
        $admin = $request->validate([
            'admin_name' => ['required', 'string', 'max:120'],
            'admin_email' => ['required', 'email', 'unique:users,email'],
            'admin_password' => ['required', 'string', 'min:8'],
            'admin_phone' => ['nullable', 'string', 'max:30'],
        ]);

        $hospital = DB::transaction(function () use ($data, $admin, $request) {
            $hospital = Hospital::create($data);
            $hospital->users()->create([
                'name' => $admin['admin_name'],
                'email' => $admin['admin_email'],
                'password' => $admin['admin_password'],
                'phone' => $admin['admin_phone'] ?? null,
                'role' => 'hospital_admin',
            ]);
            AuditLog::record('hospital.created', $hospital, ['modules' => $hospital->modules]);
            if ($leadId = $request->integer('inquiry_id')) {
                \App\Models\Inquiry::whereKey($leadId)->update(['status' => 'converted', 'hospital_id' => $hospital->id]);
            }

            return $hospital;
        });

        return response()->json($this->present($hospital), 201);
    }

    /** Signed key for running this hospital on its own computer (offline / LAN install). */
    public function offlineLicense(Request $request, Hospital $hospital, \App\Services\LicenseService $license)
    {
        $data = $request->validate([
            'expires' => ['required', 'date', 'after:today'],
            'install_id' => ['nullable', 'string', 'regex:/^[A-Za-z0-9]{4}(-[A-Za-z0-9]{4}){3}$/'],
        ], ['install_id.regex' => 'Install ID looks like ABCD-1234-EFGH-5678 (shown on the offline activation screen).']);
        $key = $license->issue($hospital, $data['expires'], $data['install_id'] ?? null);
        AuditLog::record('hospital.offline_license', $hospital, ['expires' => $data['expires'], 'install_id' => $data['install_id'] ?? null,
            'modules' => $hospital->modules]);

        return ['license' => $key, 'expires' => $data['expires'], 'install_id' => $data['install_id'] ?? null,
            'file_name' => 'HMS-'.$hospital->code.'-license-'.$data['expires'].'.key'];
    }

    public function update(Request $request, Hospital $hospital)
    {
        $data = $this->validated($request, $hospital);
        $data['billing_months'] ??= $hospital->billing_months;
        $hospital->update($data);
        AuditLog::record('hospital.updated', $hospital, $hospital->getChanges());

        return $this->present($hospital);
    }

    public function setStatus(Request $request, Hospital $hospital)
    {
        $data = $request->validate(['status' => ['required', Rule::in(['active', 'suspended'])]]);
        $hospital->update($data);

        if ($data['status'] === 'suspended') {
            // log everyone out of the suspended hospital
            DB::table('personal_access_tokens')
                ->where('tokenable_type', User::class)
                ->whereIn('tokenable_id', $hospital->users()->pluck('id'))
                ->delete();
        }
        AuditLog::record("hospital.{$data['status']}", $hospital);

        return $this->present($hospital);
    }

    public function resetAdminPassword(Request $request, Hospital $hospital)
    {
        $data = $request->validate(['password' => ['required', 'string', 'min:8']]);
        $admin = $hospital->users()->where('role', 'hospital_admin')->oldest()->firstOrFail();
        $admin->update(['password' => $data['password']]);
        AuditLog::record('hospital.admin_password_reset', $hospital);

        return response()->noContent();
    }

    public function destroy(Hospital $hospital)
    {
        AuditLog::record('hospital.deleted', null, ['id' => $hospital->id, 'name' => $hospital->name]);
        $hospital->delete();

        return response()->noContent();
    }

    protected function validated(Request $request, ?Hospital $hospital = null): array
    {
        $limit = ['nullable', 'integer', 'min:0'];

        return $request->validate([
            'name' => ['required', 'string', 'max:150'],
            'code' => ['required', 'alpha_dash', 'max:20', Rule::unique('hospitals', 'code')->ignore($hospital?->id)],
            'phone' => ['nullable', 'string', 'max:30'],
            'email' => ['nullable', 'email'],
            'address' => ['nullable', 'string', 'max:500'],
            'status' => ['sometimes', Rule::in(['active', 'suspended'])],
            'subscription_expires_at' => ['nullable', 'date'],
            'modules' => ['present', 'array'],
            'modules.*' => [Rule::in(array_keys(config('hms.modules')))],
            'max_doctors' => $limit,
            'max_patients' => $limit,
            'max_employees' => $limit,
            'max_users' => $limit,
            'notes' => ['nullable', 'string', 'max:2000'],
            'plan_id' => ['nullable', 'integer', 'exists:plans,id'],
            'billing_price' => ['nullable', 'numeric', 'min:0'],
            'billing_months' => ['nullable', 'integer', Rule::in([1, 3, 6, 12])],
        ]);
    }

    protected function present(Hospital $h): array
    {
        $h->loadMissing('plan:id,name');

        return $h->toArray() + [
            'usage' => $h->usage(), 'is_active' => $h->isActive(), 'days_left' => $h->daysLeft(),
            'cycle_price' => $h->cyclePrice(),
            'outstanding' => round((float) $h->invoices()->whereIn('status', ['unpaid', 'partial'])->get()->sum('balance'), 2),
        ];
    }
}
