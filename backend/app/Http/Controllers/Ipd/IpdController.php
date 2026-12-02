<?php

namespace App\Http\Controllers\Ipd;

use App\Http\Controllers\Controller;
use App\Models\Admission;
use App\Models\AdmissionCharge;
use App\Models\AuditLog;
use App\Models\Bed;
use App\Models\Doctor;
use App\Models\Ward;
use App\Services\IpdService;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Indoor patients: wards & beds, admissions, charges, deposits, transfers, discharge. */
class IpdController extends Controller
{
    public function __construct(protected IpdService $ipd) {}

    public const WARD_TYPES = ['general' => 'General ward', 'semi_private' => 'Semi-private', 'private' => 'Private room',
        'icu' => 'ICU', 'ccu' => 'CCU', 'nursery' => 'Nursery', 'emergency' => 'Emergency', 'other' => 'Other'];

    public const DISCHARGE_TYPES = ['normal' => 'Normal / on advice', 'lama' => 'LAMA (left against advice)',
        'referred' => 'Referred to other hospital', 'dor' => 'Discharged on request', 'expired' => 'Expired'];

    public function meta()
    {
        return [
            'ward_types' => self::WARD_TYPES,
            'discharge_types' => self::DISCHARGE_TYPES,
            'charge_categories' => IpdService::CHARGE_CATEGORIES,
        ];
    }

    /** Bed board: every ward with its beds and who is on them. */
    public function board()
    {
        $wards = Ward::with(['beds.currentAdmission' => fn ($q) => $q->select('id', 'bed_id', 'patient_id', 'doctor_id', 'admission_no', 'admitted_at')
            ->with('patient:id,mr_no,name,age,gender', 'doctor:id,name')])
            ->orderBy('name')->get();
        $beds = $wards->flatMap->beds;

        return [
            'wards' => $wards,
            'stats' => [
                'beds' => $beds->count(),
                'occupied' => $beds->where('status', 'occupied')->count(),
                'available' => $beds->where('status', 'available')->count(),
                'maintenance' => $beds->where('status', 'maintenance')->count(),
                'admitted_today' => Admission::whereDate('admitted_at', today())->where('status', '!=', 'cancelled')->count(),
                'discharged_today' => Admission::whereDate('discharged_at', today())->where('status', 'discharged')->count(),
            ],
        ];
    }

    public function index(Request $request)
    {
        $user = $request->user();
        $status = $request->input('status', 'admitted');

        $rows = Admission::with('patient:id,mr_no,name,age,gender,phone,panel_id', 'patient.panel:id,name', 'doctor:id,name', 'bed.ward:id,name', 'panel:id,name')
            ->when($status !== 'all', fn ($q) => $q->where('status', $status))
            ->when($status !== 'admitted' && ! $request->patient_id, fn ($q) => $q
                ->whereDate('admitted_at', '>=', $request->input('from', today()->subDays(30)->toDateString()))
                ->whereDate('admitted_at', '<=', $request->input('to', today()->toDateString())))
            ->when($request->patient_id, fn ($q, $id) => $q->where('patient_id', $id))
            ->when($user->role === 'doctor', fn ($q) => $q->whereIn('doctor_id', Doctor::where('user_id', $user->id)->pluck('id')))
            ->latest('admitted_at')->limit(300)->get();

        return $rows->map(fn ($a) => $a->toArray() + ['bill' => collect($this->ipd->bill($a))->only(['days', 'total', 'net', 'paid', 'balance', 'panel_billed'])]);
    }

    public function show(Admission $admission)
    {
        $this->authorizeDoctor($admission);
        $admission->load('patient.panel:id,name,discount_percent', 'doctor:id,name,specialization,qualification', 'referredBy:id,name',
            'bed.ward', 'panel:id,name', 'charges.creator:id,name', 'creator:id,name', 'discharger:id,name');

        return [
            'admission' => $admission,
            'bill' => $this->ipd->bill($admission),
            'payments' => \App\Models\LedgerEntry::with('creator:id,name')->where('source_type', Admission::class)->where('source_id', $admission->id)
                ->whereIn('entry_type', ['payment', 'refund'])->orderBy('id')->get(),
        ];
    }

    public function store(Request $request)
    {
        $data = $request->validate([
            'patient_id' => ['required', 'integer'],
            'bed_id' => ['required', 'integer'],
            'doctor_id' => ['nullable', 'integer'],
            'referred_by_id' => ['nullable', 'integer'],
            'admitted_at' => ['nullable', 'date'],
            'reason' => ['nullable', 'string', 'max:1000'],
            'provisional_diagnosis' => ['nullable', 'string', 'max:1000'],
            'attendant_name' => ['nullable', 'string', 'max:120'],
            'attendant_relation' => ['nullable', 'string', 'max:60'],
            'attendant_phone' => ['nullable', 'string', 'max:30'],
            'admission_fee' => ['nullable', 'numeric', 'min:0'],
            'deposit' => ['nullable', 'numeric', 'min:0'],
            'payment_method' => ['nullable', Rule::in(config('hms.payment_methods'))],
            'reference_no' => ['nullable', 'string', 'max:100'],
        ]);

        return response()->json($this->ipd->admit($data, $request->user()->id), 201);
    }

    public function update(Request $request, Admission $admission)
    {
        $this->authorizeDoctor($admission);
        $data = $request->validate([
            'doctor_id' => ['nullable', 'integer'],
            'reason' => ['nullable', 'string', 'max:1000'],
            'provisional_diagnosis' => ['nullable', 'string', 'max:1000'],
            'attendant_name' => ['nullable', 'string', 'max:120'],
            'attendant_relation' => ['nullable', 'string', 'max:60'],
            'attendant_phone' => ['nullable', 'string', 'max:30'],
            // discharge summary can be completed / corrected after discharge
            'discharge_type' => ['nullable', Rule::in(array_keys(self::DISCHARGE_TYPES))],
            'final_diagnosis' => ['nullable', 'string', 'max:3000'],
            'treatment' => ['nullable', 'string', 'max:5000'],
            'investigations' => ['nullable', 'string', 'max:3000'],
            'condition' => ['nullable', 'string', 'max:1000'],
            'discharge_medicines' => ['nullable', 'string', 'max:3000'],
            'discharge_advice' => ['nullable', 'string', 'max:3000'],
            'follow_up_date' => ['nullable', 'date'],
        ]);
        $admission->update($data);
        AuditLog::record('admission.updated', $admission, array_keys($data));

        return $this->show($admission);
    }

    public function addCharge(Request $request, Admission $admission)
    {
        $data = $request->validate([
            'category' => ['required', Rule::in(array_keys(IpdService::CHARGE_CATEGORIES))],
            'description' => ['nullable', 'string', 'max:200'],
            'qty' => ['nullable', 'numeric', 'gt:0'],
            'rate' => ['required', 'numeric', 'gt:0'],
            'charge_date' => ['nullable', 'date', 'before_or_equal:today'],
        ]);
        $this->ipd->addCharge($admission, $data, $request->user()->id);

        return $this->show($admission);
    }

    public function removeCharge(Admission $admission, AdmissionCharge $charge)
    {
        $this->ipd->removeCharge($admission, $charge);

        return $this->show($admission);
    }

    public function pay(Request $request, Admission $admission)
    {
        $data = $request->validate([
            'amount' => ['required', 'numeric', 'gt:0'],
            'payment_method' => ['required', Rule::in(config('hms.payment_methods'))],
            'reference_no' => ['nullable', 'string', 'max:100'],
        ]);
        $entry = $this->ipd->receivePayment($admission, (float) $data['amount'], $data['payment_method'], $data['reference_no'] ?? null, $request->user()->id);

        return $this->show($admission) + ['receipt' => $entry->load('creator:id,name')];
    }

    public function transfer(Request $request, Admission $admission)
    {
        $data = $request->validate(['bed_id' => ['required', 'integer']]);
        $this->ipd->transfer($admission, (int) $data['bed_id'], $request->user()->id);

        return $this->show($admission->refresh());
    }

    public function discharge(Request $request, Admission $admission)
    {
        $data = $request->validate([
            'discharged_at' => ['nullable', 'date'],
            'discharge_type' => ['required', Rule::in(array_keys(self::DISCHARGE_TYPES))],
            'final_diagnosis' => ['nullable', 'string', 'max:3000'],
            'treatment' => ['nullable', 'string', 'max:5000'],
            'investigations' => ['nullable', 'string', 'max:3000'],
            'condition' => ['nullable', 'string', 'max:1000'],
            'discharge_medicines' => ['nullable', 'string', 'max:3000'],
            'discharge_advice' => ['nullable', 'string', 'max:3000'],
            'follow_up_date' => ['nullable', 'date'],
            'discount' => ['nullable', 'numeric', 'min:0'],
            'bill_to_panel' => ['nullable', 'boolean'],
            'refund_method' => ['nullable', Rule::in(config('hms.payment_methods'))],
        ]);
        if (! in_array($request->user()->role, ['hospital_admin', 'accountant'], true)) {
            abort_if(($data['discount'] ?? 0) > 0, 403, 'Only admin or accountant can give a discount.');
        }
        $this->ipd->discharge($admission, $data, $request->user()->id);

        return $this->show($admission->refresh());
    }

    public function cancel(Request $request, Admission $admission)
    {
        $data = $request->validate(['reason' => ['nullable', 'string', 'max:255']]);
        $this->ipd->cancel($admission, $request->user()->id, $data['reason'] ?? null);

        return $this->show($admission->refresh());
    }

    /* ------------------------------------------------------------ setup (admin) */

    public function wards()
    {
        return Ward::withCount('beds')->with('beds')->orderBy('name')->get();
    }

    public function storeWard(Request $request)
    {
        $data = $this->validateWard($request);

        return response()->json(Ward::create($data), 201);
    }

    public function updateWard(Request $request, Ward $ward)
    {
        $ward->update($this->validateWard($request, $ward));

        return $ward;
    }

    public function destroyWard(Ward $ward)
    {
        abort_if(Bed::where('ward_id', $ward->id)->exists(), 422, 'Remove the beds of this ward first.');
        $ward->delete();

        return response()->noContent();
    }

    public function storeBeds(Request $request)
    {
        // one bed, or a range: prefix "B-" from 1 to 10
        $data = $request->validate([
            'ward_id' => ['required', 'integer'],
            'bed_no' => ['nullable', 'string', 'max:20', 'required_without:count'],
            'prefix' => ['nullable', 'string', 'max:10'],
            'count' => ['nullable', 'integer', 'min:1', 'max:100'],
            'start' => ['nullable', 'integer', 'min:1'],
            'daily_rate' => ['required', 'numeric', 'min:0'],
        ]);
        $ward = Ward::findOrFail($data['ward_id']);
        $nos = ! empty($data['count'])
            ? collect(range($data['start'] ?? 1, ($data['start'] ?? 1) + $data['count'] - 1))->map(fn ($n) => ($data['prefix'] ?? '').$n)
            : collect([$data['bed_no']]);
        $existing = Bed::where('ward_id', $ward->id)->whereIn('bed_no', $nos)->pluck('bed_no');
        abort_if($existing->isNotEmpty(), 422, 'Bed(s) already exist: '.$existing->implode(', '));
        foreach ($nos as $no) {
            Bed::create(['ward_id' => $ward->id, 'bed_no' => $no, 'daily_rate' => $data['daily_rate']]);
        }

        return response()->json($this->wards(), 201);
    }

    public function updateBed(Request $request, Bed $bed)
    {
        $data = $request->validate([
            'bed_no' => ['required', 'string', 'max:20', Rule::unique('beds')->where('ward_id', $bed->ward_id)->ignore($bed->id)],
            'daily_rate' => ['required', 'numeric', 'min:0'],
            'status' => ['nullable', Rule::in(['available', 'maintenance'])],
        ]);
        if (isset($data['status']) && $bed->status === 'occupied') {
            unset($data['status']); // occupied beds are freed by discharge / transfer only
        }
        $bed->update($data);

        return $bed;
    }

    public function destroyBed(Bed $bed)
    {
        abort_if($bed->status === 'occupied', 422, 'Bed is occupied.');
        abort_if(\App\Models\AdmissionBed::where('bed_id', $bed->id)->exists(), 422, 'Bed has admission history; set it to maintenance instead.');
        $bed->delete();

        return response()->noContent();
    }

    protected function validateWard(Request $request, ?Ward $ward = null): array
    {
        return $request->validate([
            'name' => ['required', 'string', 'max:80', Rule::unique('wards')->where('hospital_id', \App\Support\Tenant::id())->ignore($ward?->id)],
            'type' => ['required', Rule::in(array_keys(self::WARD_TYPES))],
            'is_active' => ['nullable', 'boolean'],
        ]);
    }

    /** A doctor login only opens admissions under his care. */
    protected function authorizeDoctor(Admission $admission): void
    {
        $user = request()->user();
        if ($user->role === 'doctor') {
            abort_unless(Doctor::where('user_id', $user->id)->whereKey($admission->doctor_id)->exists(), 403);
        }
    }
}
