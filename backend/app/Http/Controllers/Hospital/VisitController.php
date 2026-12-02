<?php

namespace App\Http\Controllers\Hospital;

use App\Http\Controllers\Controller;
use App\Models\Doctor;
use App\Models\Patient;
use App\Models\Visit;
use App\Services\OpdService;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** OPD tokens. */
class VisitController extends Controller
{
    public function index(Request $request)
    {
        $user = $request->user();

        return Visit::with(['patient:id,mr_no,name,phone,gender,age', 'doctor:id,name,room_no', 'referredBy:id,name', 'creator:id,name', 'panel:id,name'])
            ->withExists('prescription as has_prescription')
            // patient history = every date; otherwise one day's list (today by default)
            ->when($request->patient_id,
                fn ($q, $id) => $q->where('patient_id', $id)->reorder()->latest('visit_date')->latest('id')->limit(300),
                fn ($q) => $q->where('visit_date', $request->input('date', today()->toDateString())))
            ->when($request->doctor_id, fn ($q, $id) => $q->where('doctor_id', $id))
            ->when($request->status, fn ($q, $s) => $q->where('status', $s))
            // a doctor login only sees his own queue
            ->when($user->role === 'doctor', fn ($q) => $q->whereIn('doctor_id', Doctor::where('user_id', $user->id)->pluck('id')))
            ->when(! $request->patient_id, fn ($q) => $q->orderBy('doctor_id')->orderBy('token_no'))
            ->get();
    }

    /** Fee preview before booking (new vs follow-up). */
    public function quote(Request $request, OpdService $opd)
    {
        $data = $request->validate(['doctor_id' => ['required', 'integer'], 'patient_id' => ['required', 'integer']]);
        $doctor = Doctor::findOrFail($data['doctor_id']);
        $patient = Patient::findOrFail($data['patient_id']);
        $next = (int) Visit::where('doctor_id', $doctor->id)->where('visit_date', today()->toDateString())->max('token_no') + 1;

        return $opd->feeFor($doctor, $patient) + ['next_token' => $next];
    }

    public function store(Request $request, OpdService $opd)
    {
        $data = $request->validate([
            'patient_id' => ['required', 'integer'],
            'doctor_id' => ['required', 'integer'],
            'referred_by_id' => ['nullable', 'integer'],
            'discount' => ['nullable', 'numeric', 'min:0'],
            'paid_amount' => ['nullable', 'numeric', 'min:0'],
            'payment_method' => ['nullable', Rule::in(config('hms.payment_methods'))],
            'reference_no' => ['nullable', 'string', 'max:100'],
            'complaint' => ['nullable', 'string', 'max:500'],
            'bill_to_panel' => ['nullable', 'boolean'],
            'fee' => ['nullable', 'numeric', 'min:0'],
        ]);

        // only admin/accountant can change the fee or give a discount
        if (! in_array($request->user()->role, ['hospital_admin', 'accountant'], true)) {
            unset($data['fee']);
            abort_if(($data['discount'] ?? 0) > 0, 403, 'Only admin or accountant can give a discount.');
        }

        $visit = $opd->book($data, $request->user()->id);

        return response()->json($visit, 201);
    }

    public function show(Visit $visit)
    {
        return $visit->load('patient', 'doctor', 'referredBy', 'creator:id,name', 'panel:id,name');
    }

    public function updateStatus(Request $request, Visit $visit, OpdService $opd)
    {
        $data = $request->validate([
            'status' => ['required', Rule::in(['waiting', 'in_progress', 'completed', 'cancelled'])],
            'reason' => ['nullable', 'string', 'max:255'],
        ]);

        abort_if($visit->status === 'cancelled', 422, 'This token is already cancelled.');

        if ($data['status'] === 'cancelled') {
            abort_unless(in_array($request->user()->role, ['hospital_admin', 'accountant', 'receptionist'], true), 403);

            return $opd->cancel($visit, $request->user()->id, $data['reason'] ?? null);
        }

        $visit->update(['status' => $data['status']]);

        return $visit;
    }

    /** Public-ish queue board data for the TV screen (current hospital, today). */
    public function queue()
    {
        $visits = Visit::with('doctor:id,name,room_no')
            ->where('visit_date', today()->toDateString())
            ->whereIn('status', ['waiting', 'in_progress'])
            ->orderBy('token_no')
            ->get();

        return $visits->groupBy('doctor_id')->map(fn ($rows) => [
            'doctor' => $rows->first()->doctor,
            'current' => $rows->firstWhere('status', 'in_progress')?->token_no,
            'waiting' => $rows->where('status', 'waiting')->pluck('token_no')->values(),
        ])->values();
    }
}
