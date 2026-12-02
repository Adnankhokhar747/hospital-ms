<?php

namespace App\Models;

use App\Models\Concerns\BelongsToHospital;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Patient extends Model
{
    use BelongsToHospital;

    protected $fillable = [
        'hospital_id', 'mr_no', 'name', 'guardian_name', 'gender', 'dob', 'age',
        'phone', 'cnic', 'blood_group', 'address', 'panel_id', 'panel_member_no',
    ];

    protected function casts(): array
    {
        return ['dob' => 'date:Y-m-d'];
    }

    public function panel(): \Illuminate\Database\Eloquent\Relations\BelongsTo
    {
        return $this->belongsTo(Panel::class);
    }

    public function visits(): HasMany
    {
        return $this->hasMany(Visit::class);
    }

    public function ledger(): HasMany
    {
        return $this->hasMany(LedgerEntry::class);
    }

    /** Positive = patient owes the hospital; negative = advance. */
    public function balance(): float
    {
        return (float) $this->ledger()->selectRaw('COALESCE(SUM(debit),0) - COALESCE(SUM(credit),0) as bal')->value('bal');
    }
}
