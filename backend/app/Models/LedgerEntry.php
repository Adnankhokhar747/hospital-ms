<?php

namespace App\Models;

use App\Models\Concerns\BelongsToHospital;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\MorphTo;

/** Patient ledger row. debit = charge, credit = payment received. */
class LedgerEntry extends Model
{
    use BelongsToHospital;

    protected $table = 'patient_ledger';

    protected $fillable = [
        'hospital_id', 'patient_id', 'entry_date', 'entry_type', 'module', 'source_type', 'source_id',
        'description', 'debit', 'credit', 'payment_method', 'reference_no', 'created_by',
    ];

    protected function casts(): array
    {
        return [
            'entry_date' => 'date:Y-m-d',
            'debit' => 'decimal:2',
            'credit' => 'decimal:2',
        ];
    }

    public function patient(): BelongsTo
    {
        return $this->belongsTo(Patient::class);
    }

    public function source(): MorphTo
    {
        return $this->morphTo();
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
