<?php

namespace App\Models;

use App\Models\Concerns\BelongsToHospital;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class DoctorPayout extends Model
{
    use BelongsToHospital;

    protected $fillable = [
        'hospital_id', 'doctor_id', 'voucher_no', 'payout_date', 'type', 'amount', 'payment_method',
        'reference_no', 'period_from', 'period_to', 'notes', 'created_by',
    ];

    protected function casts(): array
    {
        return [
            'payout_date' => 'date:Y-m-d',
            'period_from' => 'date:Y-m-d',
            'period_to' => 'date:Y-m-d',
            'amount' => 'decimal:2',
        ];
    }

    public function doctor(): BelongsTo
    {
        return $this->belongsTo(Doctor::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    /** +1 adds to what the hospital owes the doctor, -1 reduces it. */
    public function sign(): int
    {
        return $this->type === 'bonus' ? 1 : -1;
    }
}
