<?php

namespace App\Models;

use App\Models\Concerns\BelongsToHospital;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Company / insurance / government panel whose employees are treated on credit. */
class Panel extends Model
{
    use BelongsToHospital;

    protected $fillable = ['hospital_id', 'name', 'type', 'contact_person', 'phone', 'email', 'address',
        'discount_percent', 'credit_limit', 'is_active', 'notes'];

    protected function casts(): array
    {
        return ['discount_percent' => 'decimal:2', 'credit_limit' => 'decimal:2', 'is_active' => 'boolean'];
    }

    public function ledger(): HasMany
    {
        return $this->hasMany(PanelLedger::class);
    }

    public function patients(): HasMany
    {
        return $this->hasMany(Patient::class);
    }

    /** What the panel owes the hospital (as of a date, inclusive). */
    public function balance(?string $upTo = null): float
    {
        return round((float) $this->ledger()->when($upTo, fn ($q) => $q->where('entry_date', '<=', $upTo))
            ->selectRaw('COALESCE(SUM(debit),0) - COALESCE(SUM(credit),0) as b')->value('b'), 2);
    }
}
