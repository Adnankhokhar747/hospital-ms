<?php

namespace App\Services;

use App\Models\Asset;
use App\Models\AssetCategory;
use App\Models\AssetMaintenance;
use App\Models\ExpenseCategory;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/** Fixed assets: register, maintenance (cost booked as an expense), depreciation, disposal. */
class AssetService
{
    public function __construct(protected FinanceService $finance) {}

    public function importDefaults(): int
    {
        $n = 0;
        foreach (config('hms.default_asset_categories') as [$name, $type, $life]) {
            $c = AssetCategory::firstOrCreate(['name' => $name], ['type' => $type, 'useful_life_years' => $life]);
            $n += $c->wasRecentlyCreated ? 1 : 0;
        }

        return $n;
    }

    public function nextCode(): string
    {
        $last = Asset::where('asset_code', 'like', 'AST-%')->orderByDesc('id')->value('asset_code');
        $n = $last ? ((int) substr($last, 4)) + 1 : 1;
        while (Asset::where('asset_code', $code = 'AST-'.str_pad((string) $n, 5, '0', STR_PAD_LEFT))->exists()) {
            $n++;
        }

        return $code;
    }

    public function create(array $data, int $userId): Asset
    {
        $this->checkPayment($data);
        $data['asset_code'] = $data['asset_code'] ?? $this->nextCode();
        $data['useful_life_years'] ??= AssetCategory::find($data['asset_category_id'])?->useful_life_years ?? 5;
        $data['salvage_value'] ??= 0;

        return Asset::create($data + ['created_by' => $userId]);
    }

    public function update(Asset $asset, array $data): Asset
    {
        $this->checkPayment($data);
        $data['useful_life_years'] ??= $asset->useful_life_years;
        $data['salvage_value'] ??= 0;
        $data['asset_code'] ??= $asset->asset_code;
        $asset->update($data);

        return $asset;
    }

    protected function checkPayment(array $data): void
    {
        if (! empty($data['payment_method']) && $data['payment_method'] !== 'cash' && empty($data['reference_no'])) {
            throw ValidationException::withMessages(['reference_no' => 'Reference / transaction # is required for non-cash payments.']);
        }
        if (isset($data['salvage_value'], $data['purchase_cost']) && (float) $data['salvage_value'] > (float) $data['purchase_cost']) {
            throw ValidationException::withMessages(['salvage_value' => 'Salvage value cannot be more than the cost.']);
        }
    }

    /** Service / repair entry. A cost is also booked in Expenses (Repair & Maintenance) so it reaches cash book and P&L. */
    public function addMaintenance(Asset $asset, array $data, int $userId): AssetMaintenance
    {
        if ($asset->status === 'disposed') {
            throw ValidationException::withMessages(['asset' => 'This asset is disposed.']);
        }

        return DB::transaction(function () use ($asset, $data, $userId) {
            $expenseId = null;
            if ((float) ($data['cost'] ?? 0) > 0) {
                $category = ExpenseCategory::firstOrCreate(['name' => 'Repair & Maintenance']);
                $expenseId = $this->finance->addExpense([
                    'expense_date' => $data['service_date'],
                    'expense_category_id' => $category->id,
                    'amount' => $data['cost'],
                    'paid_to' => $data['vendor'] ?? null,
                    'description' => mb_substr("{$asset->asset_code} {$asset->name}: {$data['description']}", 0, 250),
                    'payment_method' => $data['payment_method'] ?? 'cash',
                    'reference_no' => $data['reference_no'] ?? null,
                ], $userId)->id;
            }

            $m = $asset->maintenances()->create([
                'service_date' => $data['service_date'],
                'type' => $data['type'],
                'description' => $data['description'],
                'vendor' => $data['vendor'] ?? null,
                'cost' => $data['cost'] ?? 0,
                'payment_method' => (float) ($data['cost'] ?? 0) > 0 ? ($data['payment_method'] ?? 'cash') : null,
                'reference_no' => $data['reference_no'] ?? null,
                'next_due_date' => $data['next_due_date'] ?? null,
                'expense_id' => $expenseId,
                'created_by' => $userId,
            ]);

            $update = [];
            if (! empty($data['next_due_date'])) {
                $update['next_service_date'] = $data['next_due_date'];
            } elseif ($asset->next_service_date && $asset->next_service_date->lte(Carbon::parse($data['service_date']))) {
                $update['next_service_date'] = null; // the due service has been done
            }
            if (! empty($data['asset_status'])) {
                $update['status'] = $data['asset_status'];
            }
            if ($update) {
                $asset->update($update);
            }

            return $m;
        });
    }

    public function deleteMaintenance(AssetMaintenance $m): void
    {
        DB::transaction(function () use ($m) {
            $expense = $m->expense;
            $m->delete();
            $expense?->delete();
        });
    }

    public function dispose(Asset $asset, array $data): Asset
    {
        if (Carbon::parse($data['disposed_on'])->lt($asset->purchase_date)) {
            throw ValidationException::withMessages(['disposed_on' => 'Disposal date is before the purchase date.']);
        }
        $asset->update([
            'status' => 'disposed',
            'disposed_on' => $data['disposed_on'],
            'disposal_value' => $data['disposal_value'] ?? 0,
            'disposal_note' => $data['disposal_note'] ?? null,
            'next_service_date' => null,
        ]);

        return $asset;
    }

    /** Totals of the register + list of assets needing attention. */
    public function summary(): array
    {
        $assets = Asset::with('category:id,name')->get();
        $active = $assets->where('status', '!=', 'disposed');

        return [
            'count' => $active->count(),
            'items' => $active->sum('quantity'),
            'cost' => round((float) $active->sum('purchase_cost'), 2),
            'book_value' => round($active->sum(fn ($a) => $a->bookValue()), 2),
            'depreciation_this_month' => round($active->sum(fn ($a) => $a->depreciationBetween(today()->startOfMonth()->toDateString(), today()->toDateString())), 2),
            'under_maintenance' => $assets->where('status', 'under_maintenance')->count(),
            'disposed' => $assets->where('status', 'disposed')->count(),
            'maintenance_cost_this_year' => round((float) AssetMaintenance::whereYear('service_date', today()->year)->sum('cost'), 2),
            'by_category' => $active->groupBy(fn ($a) => $a->category?->name ?? 'Other')->map(fn ($g, $name) => [
                'category' => $name, 'count' => $g->count(), 'items' => $g->sum('quantity'),
                'cost' => round((float) $g->sum('purchase_cost'), 2), 'book_value' => round($g->sum(fn ($a) => $a->bookValue()), 2),
            ])->values(),
            'attention' => $active->filter(fn ($a) => $a->alerts())->map(fn ($a) => [
                'id' => $a->id, 'asset_code' => $a->asset_code, 'name' => $a->name, 'location' => $a->location, 'alerts' => $a->alerts(),
                'next_service_date' => $a->next_service_date?->toDateString(), 'warranty_until' => $a->warranty_until?->toDateString(),
                'amc_until' => $a->amc_until?->toDateString(),
            ])->values(),
        ];
    }

    /** Total depreciation charged in the period (for profit & loss). */
    public function depreciationBetween(string $from, string $to): float
    {
        return round(Asset::whereDate('purchase_date', '<=', $to)->get()->sum(fn ($a) => $a->depreciationBetween($from, $to)), 2);
    }

    /** Year-by-year schedule for one asset. */
    public function schedule(Asset $asset): array
    {
        $rows = [];
        $year = $asset->purchase_date->year;
        $endYear = $asset->purchase_date->copy()->addYears($asset->useful_life_years)->year;
        for ($y = $year; $y <= $endYear; $y++) {
            $from = max("{$y}-01-01", $asset->purchase_date->toDateString());
            $dep = $asset->depreciationBetween($from, "{$y}-12-31");
            if ($dep <= 0 && $y > $year) {
                break;
            }
            $rows[] = ['year' => $y, 'depreciation' => $dep, 'book_value_end' => $asset->bookValue(Carbon::create($y, 12, 31))];
        }

        return $rows;
    }
}
