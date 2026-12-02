<?php

namespace App\Services;

use App\Models\AuditLog;
use App\Models\LedgerEntry;
use App\Models\Panel;
use App\Models\PanelLedger;
use App\Models\Patient;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Validation\ValidationException;

/**
 * Panel (company / insurance) credit billing.
 * Billing an amount to a panel moves it off the patient's account (patient ledger credit, type "panel")
 * and onto the panel's account (panel ledger debit). Income is unchanged — it was earned when charged.
 */
class PanelService
{
    /** Panel this patient can be billed to, or a validation error. */
    public function panelFor(Patient $patient): Panel
    {
        $panel = $patient->panel_id ? Panel::find($patient->panel_id) : null;
        if (! $panel || ! $panel->is_active) {
            throw ValidationException::withMessages(['bill_to_panel' => 'This patient is not registered with an active panel.']);
        }
        if ($panel->credit_limit !== null && (float) $panel->credit_limit > 0 && $panel->balance() >= (float) $panel->credit_limit) {
            throw ValidationException::withMessages(['bill_to_panel' => "{$panel->name} has reached its credit limit (Rs ".number_format((float) $panel->credit_limit).').']);
        }

        return $panel;
    }

    public function bill(Panel $panel, Patient $patient, Model $source, string $module, float $amount, string $description, int $userId): void
    {
        $amount = round($amount, 2);
        if ($amount <= 0) {
            return;
        }
        $member = $patient->panel_member_no ? " (#{$patient->panel_member_no})" : '';

        LedgerEntry::create([
            'patient_id' => $patient->id, 'entry_date' => today()->toDateString(), 'entry_type' => 'panel', 'module' => $module,
            'source_type' => $source::class, 'source_id' => $source->getKey(),
            'description' => "Billed to {$panel->name}", 'credit' => $amount, 'created_by' => $userId,
        ]);
        PanelLedger::create([
            'panel_id' => $panel->id, 'patient_id' => $patient->id, 'entry_date' => today()->toDateString(), 'entry_type' => 'charge',
            'module' => $module, 'source_type' => $source::class, 'source_id' => $source->getKey(),
            'description' => "{$description} — {$patient->name}{$member}", 'debit' => $amount, 'created_by' => $userId,
        ]);
    }

    /** Undo what was billed to the panel for this source (token / lab order cancelled). */
    public function reverse(Model $source, int $userId, string $reason = 'Cancelled', ?float $amount = null): void
    {
        $rows = PanelLedger::where('source_type', $source::class)->where('source_id', $source->getKey())->get();
        $net = round((float) $rows->sum('debit') - (float) $rows->sum('credit'), 2);
        if ($amount !== null) {
            $net = min($net, round($amount, 2)); // partial, e.g. medicines returned
        }
        if ($net <= 0) {
            return;
        }
        $first = $rows->firstWhere('entry_type', 'charge');

        PanelLedger::create([
            'panel_id' => $first->panel_id, 'patient_id' => $first->patient_id, 'entry_date' => today()->toDateString(),
            'entry_type' => 'reversal', 'module' => $first->module, 'source_type' => $source::class, 'source_id' => $source->getKey(),
            'description' => "{$reason}: {$first->description}", 'credit' => $net, 'created_by' => $userId,
        ]);
        LedgerEntry::create([
            'patient_id' => $first->patient_id, 'entry_date' => today()->toDateString(), 'entry_type' => 'panel', 'module' => $first->module,
            'source_type' => $source::class, 'source_id' => $source->getKey(),
            'description' => 'Panel billing reversed', 'debit' => $net, 'created_by' => $userId,
        ]);
    }

    /** Money received from the panel (and/or amount the panel deducted that will never be paid). */
    public function receive(Panel $panel, array $data, int $userId): array
    {
        $amount = round((float) ($data['amount'] ?? 0), 2);
        $writeoff = round((float) ($data['writeoff'] ?? 0), 2);
        if ($amount <= 0 && $writeoff <= 0) {
            throw ValidationException::withMessages(['amount' => 'Enter the amount received or deducted.']);
        }
        if ($amount > 0 && ($data['payment_method'] ?? 'cash') !== 'cash' && empty($data['reference_no'])) {
            throw ValidationException::withMessages(['reference_no' => 'Cheque / transaction # is required for non-cash payments.']);
        }
        $date = $data['date'] ?? today()->toDateString();
        $rows = [];
        if ($amount > 0) {
            $rows[] = PanelLedger::create([
                'panel_id' => $panel->id, 'entry_date' => $date, 'entry_type' => 'payment',
                'description' => 'Payment received'.(! empty($data['notes']) ? " — {$data['notes']}" : ''),
                'credit' => $amount, 'payment_method' => $data['payment_method'] ?? 'cash', 'reference_no' => $data['reference_no'] ?? null,
                'created_by' => $userId,
            ]);
        }
        if ($writeoff > 0) {
            $rows[] = PanelLedger::create([
                'panel_id' => $panel->id, 'entry_date' => $date, 'entry_type' => 'writeoff',
                'description' => 'Deducted by panel / written off'.(! empty($data['notes']) ? " — {$data['notes']}" : ''),
                'credit' => $writeoff, 'reference_no' => $data['reference_no'] ?? null, 'created_by' => $userId,
            ]);
        }
        AuditLog::record('panel.payment', $panel, ['amount' => $amount, 'writeoff' => $writeoff]);

        return $rows;
    }

    /** Monthly / period statement to send to the company. */
    public function statement(Panel $panel, string $from, string $to): array
    {
        $rows = PanelLedger::with('patient:id,mr_no,name,panel_member_no', 'creator:id,name')->where('panel_id', $panel->id)
            ->whereBetween('entry_date', [$from, $to])->orderBy('entry_date')->orderBy('id')->get();
        $opening = $panel->balance(\Illuminate\Support\Carbon::parse($from)->subDay()->toDateString());
        $running = $opening;
        $rows = $rows->map(function ($r) use (&$running) {
            $running = round($running + (float) $r->debit - (float) $r->credit, 2);

            return $r->toArray() + ['balance' => $running];
        });
        $charges = $rows->where('entry_type', 'charge');

        return [
            'panel' => $panel,
            'from' => $from,
            'to' => $to,
            'opening' => $opening,
            'rows' => $rows->values(),
            'billed' => round((float) $charges->sum('debit'), 2),
            'reversed' => round((float) $rows->where('entry_type', 'reversal')->sum('credit'), 2),
            'received' => round((float) $rows->where('entry_type', 'payment')->sum('credit'), 2),
            'written_off' => round((float) $rows->where('entry_type', 'writeoff')->sum('credit'), 2),
            'closing' => $running,
            'by_module' => $charges->groupBy('module')->map(fn ($g) => round((float) $g->sum('debit'), 2)),
            'patients' => $charges->groupBy('patient_id')->count(),
        ];
    }
}
