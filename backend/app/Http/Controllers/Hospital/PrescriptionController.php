<?php

namespace App\Http\Controllers\Hospital;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Doctor;
use App\Models\LabTest;
use App\Models\Medicine;
use App\Models\Prescription;
use App\Models\PrescriptionItem;
use App\Models\Visit;
use App\Support\DocNumber;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** Doctor's prescription (nuskha) for an OPD visit; the medical store dispenses from it. */
class PrescriptionController extends Controller
{
    protected const WITH = ['items', 'patient:id,mr_no,name,age,gender,phone,guardian_name,blood_group,panel_id', 'patient.panel:id,name',
        'doctor:id,name,specialization,qualification,room_no', 'visit:id,token_no,visit_date,visit_type,status', 'creator:id,name',
        'sale:id,sale_no,net_amount'];

    public function index(Request $request)
    {
        $user = $request->user();

        return Prescription::with(self::WITH)
            ->when($request->patient_id, fn ($q, $id) => $q->where('patient_id', $id),
                fn ($q) => $q->whereDate('created_at', $request->input('date', today()->toDateString())))
            ->when($request->search, fn ($q, $s) => $q->where(fn ($w) => $w->where('rx_no', 'like', "%{$s}%")
                ->orWhereHas('patient', fn ($p) => $p->where('name', 'like', "%{$s}%")->orWhere('mr_no', 'like', "%{$s}%")->orWhere('phone', 'like', "%{$s}%"))))
            ->when($request->boolean('pending'), fn ($q) => $q->whereNull('pharmacy_sale_id')->whereHas('items'))
            ->when($user->role === 'doctor' && ! $request->patient_id, fn ($q) => $q->whereIn('doctor_id', $this->myDoctorIds($user->id)))
            ->latest('id')->limit(200)->get();
    }

    public function show(Prescription $prescription)
    {
        return $prescription->load(self::WITH);
    }

    /** Consultation screen data: the visit, its prescription (if any) and the patient's earlier prescriptions. */
    public function forVisit(Request $request, Visit $visit)
    {
        $visit->load('patient.panel:id,name', 'doctor:id,name,specialization,qualification,room_no', 'referredBy:id,name');

        return [
            'visit' => $visit,
            'prescription' => Prescription::with(self::WITH)->where('visit_id', $visit->id)->first(),
            'history' => Prescription::with('items', 'doctor:id,name')->where('patient_id', $visit->patient_id)
                ->where(fn ($q) => $q->whereNull('visit_id')->orWhere('visit_id', '!=', $visit->id))
                ->latest('id')->limit(10)->get(),
            'can_edit' => $this->canWrite($request, $visit),
        ];
    }

    public function save(Request $request, Visit $visit)
    {
        abort_unless($this->canWrite($request, $visit), 403, 'Only the visit\'s doctor (or admin) can write this prescription.');
        abort_if($visit->status === 'cancelled', 422, 'This token is cancelled.');

        $data = $request->validate([
            'vitals' => ['nullable', 'array'],
            'vitals.*' => ['nullable', 'string', 'max:30'],
            'complaint' => ['nullable', 'string', 'max:2000'],
            'history' => ['nullable', 'string', 'max:2000'],
            'examination' => ['nullable', 'string', 'max:2000'],
            'diagnosis' => ['nullable', 'string', 'max:2000'],
            'advice' => ['nullable', 'string', 'max:2000'],
            'follow_up_date' => ['nullable', 'date'],
            'lab_test_ids' => ['nullable', 'array'],
            'lab_test_ids.*' => ['integer'],
            'items' => ['nullable', 'array', 'max:40'],
            'items.*.medicine_id' => ['nullable', 'integer'],
            'items.*.name' => ['required', 'string', 'max:150'],
            'items.*.dose' => ['nullable', 'string', 'max:40'],
            'items.*.days' => ['nullable', 'integer', 'min:0', 'max:365'],
            'items.*.instructions' => ['nullable', 'string', 'max:150'],
            'items.*.qty' => ['nullable', 'integer', 'min:0', 'max:10000'],
            'complete_visit' => ['nullable', 'boolean'],
        ]);

        $rx = DocNumber::retry(fn () => DB::transaction(function () use ($data, $visit, $request) {
            $rx = Prescription::firstOrNew(['visit_id' => $visit->id]);
            abort_if($rx->exists && $rx->pharmacy_sale_id, 422, 'Medicines from this prescription are already sold; it cannot be changed.');
            $tests = ! empty($data['lab_test_ids'])
                ? LabTest::whereIn('id', $data['lab_test_ids'])->get(['id', 'name', 'price'])->map(fn ($t) => ['id' => $t->id, 'name' => $t->name, 'price' => (float) $t->price])->values()->all()
                : [];
            $vitals = array_filter($data['vitals'] ?? [], fn ($v) => $v !== null && $v !== '');

            $rx->fill([
                'patient_id' => $visit->patient_id,
                'doctor_id' => $visit->doctor_id,
                'vitals' => $vitals ?: null,
                'complaint' => $data['complaint'] ?? null,
                'history' => $data['history'] ?? null,
                'examination' => $data['examination'] ?? null,
                'diagnosis' => $data['diagnosis'] ?? null,
                'advice' => $data['advice'] ?? null,
                'follow_up_date' => $data['follow_up_date'] ?? null,
                'lab_tests' => $tests ?: null,
            ]);
            if (! $rx->exists) {
                $rx->rx_no = DocNumber::next(Prescription::class, 'rx_no', 'RX');
                $rx->created_by = $request->user()->id;
            }
            $rx->save();

            // medicine ids must belong to this hospital (tenant scope)
            $validMeds = Medicine::whereIn('id', collect($data['items'] ?? [])->pluck('medicine_id')->filter())->pluck('id')->all();
            $rx->items()->delete();
            foreach (array_values($data['items'] ?? []) as $i => $item) {
                PrescriptionItem::create([
                    'prescription_id' => $rx->id,
                    'medicine_id' => in_array($item['medicine_id'] ?? null, $validMeds, true) ? $item['medicine_id'] : null,
                    'name' => $item['name'],
                    'dose' => $item['dose'] ?? null,
                    'days' => $item['days'] ?? null,
                    'instructions' => $item['instructions'] ?? null,
                    'qty' => $item['qty'] ?? null,
                    'sort' => $i,
                ]);
            }

            if (! empty($data['complete_visit']) && $visit->status !== 'completed') {
                $visit->update(['status' => 'completed']);
            }
            AuditLog::record('prescription.saved', $rx, ['visit' => $visit->id, 'items' => count($data['items'] ?? [])]);

            return $rx;
        }));

        return response()->json($rx->load(self::WITH));
    }

    /** Store counter: prescription lines with current stock and price, ready for the POS cart. */
    public function pos(Prescription $prescription, \App\Services\PharmacyService $ph)
    {
        $prescription->load(self::WITH);
        $meds = Medicine::whereIn('id', $prescription->items->pluck('medicine_id')->filter())->get()->keyBy('id');

        return $prescription->toArray() + [
            'lines' => $prescription->items->map(function ($i) use ($meds, $ph) {
                $m = $i->medicine_id ? ($meds[$i->medicine_id] ?? null) : null;
                if (! $m) {
                    return ['item' => $i, 'pos' => null];
                }
                $batches = $ph->sellableBatches($m->id);

                return ['item' => $i, 'pos' => [
                    'id' => $m->id, 'name' => $m->name, 'strength' => $m->strength, 'form' => $m->form, 'generic_name' => $m->generic_name,
                    'rack' => $m->rack, 'stock' => (int) $batches->sum('qty'),
                    'price' => (float) ($batches->first()?->sale_price ?? $m->sale_price),
                    'next_expiry' => $batches->first()?->expiry_date?->toDateString(),
                ]];
            })->values(),
        ];
    }

    /** Tests the doctor can advise (lab catalogue), when the laboratory module is on. */
    public function labTests()
    {
        if (! in_array('laboratory', \App\Support\Tenant::get()->modules ?? [], true)) {
            return [];
        }

        return LabTest::where('is_active', true)->orderBy('category')->orderBy('name')->get(['id', 'name', 'category', 'price']);
    }

    /** Medicine names for the doctor: the store's list (with stock) when the pharmacy module is on. */
    public function medicines(Request $request)
    {
        $q = trim((string) $request->q);
        if (mb_strlen($q) < 2) {
            return [];
        }
        $fromStore = Medicine::where('is_active', true)
            ->where(fn ($w) => $w->where('name', 'like', "%{$q}%")->orWhere('generic_name', 'like', "%{$q}%"))
            ->withSum(['batches as stock' => fn ($b) => $b->where('qty', '>', 0)->where(fn ($e) => $e->whereNull('expiry_date')->orWhere('expiry_date', '>', today()->toDateString()))], 'qty')
            ->orderBy('name')->limit(12)->get()
            ->map(fn ($m) => ['medicine_id' => $m->id, 'name' => trim("{$m->name} {$m->strength}"), 'form' => $m->form, 'generic' => $m->generic_name, 'stock' => (int) $m->stock]);
        // names this hospital's doctors wrote before (free text, not in store)
        $used = PrescriptionItem::whereNull('medicine_id')->where('name', 'like', "%{$q}%")
            ->whereHas('prescription')->distinct()->limit(8)->pluck('name')
            ->map(fn ($n) => ['medicine_id' => null, 'name' => $n, 'form' => null, 'generic' => null, 'stock' => null]);

        return $fromStore->concat($used->reject(fn ($u) => $fromStore->contains('name', $u['name'])))->values();
    }

    protected function canWrite(Request $request, Visit $visit): bool
    {
        $user = $request->user();

        return $user->role === 'hospital_admin'
            || ($user->role === 'doctor' && in_array($visit->doctor_id, $this->myDoctorIds($user->id), true));
    }

    protected function myDoctorIds(int $userId): array
    {
        return Doctor::where('user_id', $userId)->pluck('id')->all();
    }
}
