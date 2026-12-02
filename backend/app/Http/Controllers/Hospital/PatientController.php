<?php

namespace App\Http\Controllers\Hospital;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\LedgerEntry;
use App\Models\Patient;
use App\Services\LimitGuard;
use App\Services\OpdService;
use App\Support\Tenant;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class PatientController extends Controller
{
    public function index(Request $request)
    {
        return Patient::with('panel:id,name,discount_percent')
            ->when($request->search, function ($q, $s) {
                $q->where(fn ($q) => $q->where('name', 'like', "%{$s}%")
                    ->orWhere('mr_no', 'like', "%{$s}%")
                    ->orWhere('phone', 'like', "%{$s}%")
                    ->orWhere('cnic', 'like', "%{$s}%"));
            })
            ->latest('id')
            ->paginate($request->integer('per_page', 25));
    }

    public function show(Patient $patient)
    {
        return $patient->load('panel:id,name,discount_percent')->toArray() + [
            'balance' => $patient->balance(),
            'visits_count' => $patient->visits()->count(),
            'last_visit' => $patient->visits()->with('doctor:id,name')->latest('visit_date')->latest('id')->first(),
        ];
    }

    public function store(Request $request, OpdService $opd)
    {
        LimitGuard::check(Tenant::get(), 'patients');
        $data = $this->validated($request);
        $data['mr_no'] = $opd->nextMrNo();
        $patient = Patient::create($data);
        AuditLog::record('patient.created', $patient);

        return response()->json($patient->load('panel:id,name,discount_percent'), 201);
    }

    public function update(Request $request, Patient $patient)
    {
        $patient->update($this->validated($request));
        AuditLog::record('patient.updated', $patient, $patient->getChanges());

        return $patient->load('panel:id,name,discount_percent');
    }

    /** Full ledger with running balance. */
    public function ledger(Request $request, Patient $patient)
    {
        $rows = $patient->ledger()
            ->with('creator:id,name')
            ->when($request->from, fn ($q, $d) => $q->where('entry_date', '>=', $d))
            ->when($request->to, fn ($q, $d) => $q->where('entry_date', '<=', $d))
            ->orderBy('entry_date')->orderBy('id')
            ->get();

        $opening = 0.0;
        if ($request->from) {
            $opening = (float) $patient->ledger()->where('entry_date', '<', $request->from)
                ->selectRaw('COALESCE(SUM(debit),0) - COALESCE(SUM(credit),0) as b')->value('b');
        }

        $running = $opening;
        $rows->each(function ($r) use (&$running) {
            $running += (float) $r->debit - (float) $r->credit;
            $r->balance = round($running, 2);
        });

        return [
            'patient' => $patient,
            'opening_balance' => round($opening, 2),
            'total_debit' => round((float) $rows->sum('debit'), 2),
            'total_credit' => round((float) $rows->sum('credit'), 2),
            'closing_balance' => round($running, 2),
            'entries' => $rows,
        ];
    }

    /** Receive a payment (or advance) from the patient against the ledger. */
    public function payment(Request $request, Patient $patient)
    {
        $data = $request->validate([
            'amount' => ['required', 'numeric', 'gt:0'],
            'payment_method' => ['required', Rule::in(config('hms.payment_methods'))],
            'reference_no' => ['nullable', 'string', 'max:100', Rule::requiredIf(fn () => $request->payment_method !== 'cash')],
            'description' => ['nullable', 'string', 'max:255'],
        ]);

        $entry = DB::transaction(fn () => LedgerEntry::create([
            'patient_id' => $patient->id,
            'entry_date' => today()->toDateString(),
            'entry_type' => 'payment',
            'module' => 'other',
            'description' => $data['description'] ?? 'Payment received',
            'credit' => $data['amount'],
            'payment_method' => $data['payment_method'],
            'reference_no' => $data['reference_no'] ?? null,
            'created_by' => $request->user()->id,
        ]));
        AuditLog::record('patient.payment', $entry, ['amount' => $data['amount']]);

        return response()->json(['entry' => $entry, 'balance' => $patient->balance()], 201);
    }

    protected function validated(Request $request): array
    {
        return $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'guardian_name' => ['nullable', 'string', 'max:120'],
            'gender' => ['nullable', Rule::in(['male', 'female', 'other'])],
            'dob' => ['nullable', 'date', 'before_or_equal:today'],
            'age' => ['nullable', 'integer', 'min:0', 'max:150'],
            'phone' => ['nullable', 'string', 'max:30'],
            'cnic' => ['nullable', 'string', 'max:20'],
            'blood_group' => ['nullable', 'string', 'max:5'],
            'address' => ['nullable', 'string', 'max:500'],
            'panel_id' => ['nullable', 'integer', Rule::exists('panels', 'id')->where('hospital_id', Tenant::id())],
            'panel_member_no' => ['nullable', 'string', 'max:60'],
        ]);
    }
}
