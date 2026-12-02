<?php

namespace App\Http\Controllers\Panel;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Panel;
use App\Models\PanelLedger;
use App\Models\Patient;
use App\Services\PanelService;
use App\Support\Tenant;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Panel companies / insurance: setup, patients, statement, payments. */
class PanelController extends Controller
{
    public const TYPES = ['company' => 'Company / Corporate', 'insurance' => 'Insurance', 'government' => 'Government / Sehat card', 'other' => 'Other'];

    public function __construct(protected PanelService $panels) {}

    /** Short list for patient forms and billing screens (any patient-facing user). */
    public function options()
    {
        if (! in_array('panels', Tenant::get()->modules ?? [], true)) {
            return [];
        }

        return Panel::where('is_active', true)->orderBy('name')->get(['id', 'name', 'type', 'discount_percent']);
    }

    public function index()
    {
        $balances = PanelLedger::selectRaw('panel_id, SUM(debit) as billed, SUM(credit) as credited')->groupBy('panel_id')->get()->keyBy('panel_id');
        $month = PanelLedger::where('entry_type', 'charge')->where('entry_date', '>=', today()->startOfMonth()->toDateString())
            ->selectRaw('panel_id, SUM(debit) as amt')->groupBy('panel_id')->pluck('amt', 'panel_id');

        return Panel::withCount('patients')->orderBy('name')->get()->map(fn ($p) => $p->toArray() + [
            'balance' => round((float) ($balances[$p->id]->billed ?? 0) - (float) ($balances[$p->id]->credited ?? 0), 2),
            'this_month' => round((float) ($month[$p->id] ?? 0), 2),
        ]);
    }

    public function show(Panel $panel)
    {
        return $panel->toArray() + [
            'balance' => $panel->balance(),
            'patients' => Patient::where('panel_id', $panel->id)->orderBy('name')->limit(500)->get(['id', 'mr_no', 'name', 'phone', 'panel_member_no']),
        ];
    }

    public function store(Request $request)
    {
        $panel = Panel::create($this->validated($request));
        AuditLog::record('panel.created', $panel);

        return response()->json($panel, 201);
    }

    public function update(Request $request, Panel $panel)
    {
        $panel->update($this->validated($request, $panel));

        return $panel;
    }

    public function destroy(Panel $panel)
    {
        abort_if($panel->ledger()->exists(), 422, 'Panel has billing history; mark it inactive instead.');
        Patient::where('panel_id', $panel->id)->update(['panel_id' => null]);
        $panel->delete();

        return response()->noContent();
    }

    public function statement(Request $request, Panel $panel)
    {
        $data = $request->validate(['from' => ['nullable', 'date'], 'to' => ['nullable', 'date']]);

        return $this->panels->statement($panel, $data['from'] ?? today()->startOfMonth()->toDateString(), $data['to'] ?? today()->toDateString());
    }

    public function pay(Request $request, Panel $panel)
    {
        $data = $request->validate([
            'amount' => ['nullable', 'numeric', 'min:0'],
            'writeoff' => ['nullable', 'numeric', 'min:0'],
            'payment_method' => ['nullable', Rule::in(config('hms.payment_methods'))],
            'reference_no' => ['nullable', 'string', 'max:100'],
            'date' => ['nullable', 'date', 'before_or_equal:today'],
            'notes' => ['nullable', 'string', 'max:255'],
        ]);
        $this->panels->receive($panel, $data, $request->user()->id);

        return ['balance' => $panel->balance()];
    }

    public function destroyEntry(Panel $panel, PanelLedger $entry)
    {
        abort_unless($entry->panel_id === $panel->id && in_array($entry->entry_type, ['payment', 'writeoff'], true), 422, 'Only payments / deductions can be removed.');
        AuditLog::record('panel.payment_removed', $panel, ['amount' => $entry->credit, 'type' => $entry->entry_type]);
        $entry->delete();

        return response()->noContent();
    }

    protected function validated(Request $request, ?Panel $panel = null): array
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:150', Rule::unique('panels')->where('hospital_id', Tenant::id())->ignore($panel?->id)],
            'type' => ['required', Rule::in(array_keys(self::TYPES))],
            'contact_person' => ['nullable', 'string', 'max:120'],
            'phone' => ['nullable', 'string', 'max:30'],
            'email' => ['nullable', 'email', 'max:150'],
            'address' => ['nullable', 'string', 'max:500'],
            'discount_percent' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'credit_limit' => ['nullable', 'numeric', 'min:0'],
            'is_active' => ['nullable', 'boolean'],
            'notes' => ['nullable', 'string', 'max:1000'],
        ]);
        $data['discount_percent'] ??= 0;

        return $data;
    }
}
