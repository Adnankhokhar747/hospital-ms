<?php

namespace App\Http\Controllers\Hospital;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Doctor;
use App\Services\LimitGuard;
use App\Support\Tenant;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class DoctorController extends Controller
{
    public function index(Request $request)
    {
        return Doctor::query()
            ->when($request->type, fn ($q, $t) => $q->where('type', $t))
            ->when($request->boolean('active'), fn ($q) => $q->where('is_active', true))
            ->when($request->search, fn ($q, $s) => $q->where(fn ($q) => $q->where('name', 'like', "%{$s}%")->orWhere('specialization', 'like', "%{$s}%")))
            ->withCount(['visits as today_tokens' => fn ($q) => $q->where('visit_date', today()->toDateString())->where('status', '!=', 'cancelled')])
            ->orderBy('name')
            ->get();
    }

    public function show(Doctor $doctor)
    {
        return $doctor;
    }

    public function store(Request $request)
    {
        $data = $this->validated($request);
        if ($data['type'] === 'internal') {
            LimitGuard::check(Tenant::get(), 'doctors');
        }
        $doctor = Doctor::create($data);
        AuditLog::record('doctor.created', $doctor);

        return response()->json($doctor, 201);
    }

    public function update(Request $request, Doctor $doctor)
    {
        $data = $this->validated($request);
        if ($data['type'] === 'internal' && $doctor->type !== 'internal') {
            LimitGuard::check(Tenant::get(), 'doctors');
        }
        $doctor->update($data);
        AuditLog::record('doctor.updated', $doctor, $doctor->getChanges());

        return $doctor;
    }

    public function destroy(Doctor $doctor)
    {
        if ($doctor->visits()->exists()) {
            $doctor->update(['is_active' => false]);

            return response()->json(['message' => 'Doctor has visit history, so he was deactivated instead of deleted.']);
        }
        $doctor->delete();

        return response()->noContent();
    }

    protected function validated(Request $request): array
    {
        $share = ['required', Rule::in(['percent', 'fixed'])];
        $money = ['nullable', 'numeric', 'min:0'];

        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'specialization' => ['nullable', 'string', 'max:120'],
            'qualification' => ['nullable', 'string', 'max:150'],
            'phone' => ['nullable', 'string', 'max:30'],
            'room_no' => ['nullable', 'string', 'max:20'],
            'type' => ['required', Rule::in(['internal', 'external'])],
            'consultation_fee' => $money,
            'followup_fee' => $money,
            'followup_days' => ['nullable', 'integer', 'min:0', 'max:365'],
            'opd_share_type' => $share,
            'opd_share_value' => $money,
            'referral_share_type' => $share,
            'referral_share_value' => $money,
            'lab_share_type' => ['sometimes', Rule::in(['percent', 'fixed'])],
            'lab_share_value' => $money,
            'daily_token_limit' => ['nullable', 'integer', 'min:1'],
            'is_active' => ['boolean'],
            'user_id' => ['nullable', Rule::exists('users', 'id')->where('hospital_id', Tenant::id())],
        ]);

        $data['lab_share_type'] ??= 'percent';
        foreach (['opd', 'referral', 'lab'] as $k) {
            if ($data["{$k}_share_type"] === 'percent' && ($data["{$k}_share_value"] ?? 0) > 100) {
                abort(422, 'Percentage share cannot be more than 100.');
            }
        }

        // nullable money fields -> 0
        foreach (['consultation_fee', 'followup_fee', 'opd_share_value', 'referral_share_value', 'lab_share_value', 'followup_days'] as $k) {
            $data[$k] ??= 0;
        }

        return $data;
    }
}
