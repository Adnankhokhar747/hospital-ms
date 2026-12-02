<?php

namespace App\Models;

use App\Models\Concerns\BelongsToHospital;
use Carbon\Carbon;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** A fixed asset. Depreciation is straight-line per month: (cost − salvage) / (life × 12). */
class Asset extends Model
{
    use BelongsToHospital;

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return [
            'purchase_date' => 'date:Y-m-d', 'warranty_until' => 'date:Y-m-d', 'amc_until' => 'date:Y-m-d',
            'next_service_date' => 'date:Y-m-d', 'disposed_on' => 'date:Y-m-d',
            'purchase_cost' => 'decimal:2', 'salvage_value' => 'decimal:2', 'disposal_value' => 'decimal:2',
            'quantity' => 'integer', 'useful_life_years' => 'integer',
        ];
    }

    public function category(): BelongsTo { return $this->belongsTo(AssetCategory::class, 'asset_category_id'); }
    public function department(): BelongsTo { return $this->belongsTo(Department::class); }
    public function maintenances(): HasMany { return $this->hasMany(AssetMaintenance::class)->latest('service_date')->latest('id'); }
    public function creator(): BelongsTo { return $this->belongsTo(User::class, 'created_by'); }

    public function monthlyDepreciation(): float
    {
        $months = max(1, $this->useful_life_years * 12);

        return max(0, ((float) $this->purchase_cost - (float) $this->salvage_value) / $months);
    }

    /** Whole months of use, from the purchase month up to and including the month of $date (stops at disposal). */
    protected function monthsUsed(CarbonInterface $date): int
    {
        $end = $this->disposed_on && $this->disposed_on->lt($date) ? $this->disposed_on : $date;
        if ($end->lt($this->purchase_date->copy()->startOfMonth())) {
            return 0;
        }
        $m = ($end->year - $this->purchase_date->year) * 12 + ($end->month - $this->purchase_date->month) + 1;

        return max(0, min($m, $this->useful_life_years * 12));
    }

    public function accumulatedDepreciation(?CarbonInterface $asOf = null): float
    {
        return round($this->monthlyDepreciation() * $this->monthsUsed($asOf ?? today()), 2);
    }

    public function bookValue(?CarbonInterface $asOf = null): float
    {
        return round((float) $this->purchase_cost - $this->accumulatedDepreciation($asOf), 2);
    }

    /** Depreciation charged for the months inside [from, to]. */
    public function depreciationBetween(string $from, string $to): float
    {
        $before = Carbon::parse($from)->startOfMonth()->subDay();

        return round($this->accumulatedDepreciation(Carbon::parse($to)) - $this->accumulatedDepreciation($before), 2);
    }

    public function present(): array
    {
        return $this->toArray() + [
            'monthly_depreciation' => round($this->monthlyDepreciation(), 2),
            'accumulated_depreciation' => $this->accumulatedDepreciation(),
            'book_value' => $this->bookValue(),
            'alerts' => $this->alerts(),
        ];
    }

    /** Service due / warranty or AMC ending within 30 days (or already past). */
    public function alerts(): array
    {
        if ($this->status === 'disposed') {
            return [];
        }
        $out = [];
        $soon = today()->addDays(30);
        if ($this->next_service_date && $this->next_service_date->lte($soon)) {
            $out[] = $this->next_service_date->lt(today()) ? 'service_overdue' : 'service_due';
        }
        if ($this->warranty_until && $this->warranty_until->gte(today()) && $this->warranty_until->lte($soon)) {
            $out[] = 'warranty_ending';
        }
        if ($this->amc_until && $this->amc_until->lte($soon)) {
            $out[] = $this->amc_until->lt(today()) ? 'amc_expired' : 'amc_ending';
        }

        return $out;
    }
}
