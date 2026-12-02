<?php

namespace App\Models;

use App\Models\Concerns\BelongsToHospital;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Doctor's prescription for one OPD visit. */
class Prescription extends Model
{
    use BelongsToHospital;

    protected $fillable = ['hospital_id', 'rx_no', 'visit_id', 'patient_id', 'doctor_id', 'vitals', 'complaint', 'history',
        'examination', 'diagnosis', 'advice', 'lab_tests', 'follow_up_date', 'pharmacy_sale_id', 'created_by'];

    protected function casts(): array
    {
        return ['vitals' => 'array', 'lab_tests' => 'array', 'follow_up_date' => 'date:Y-m-d'];
    }

    public function items(): HasMany
    {
        return $this->hasMany(PrescriptionItem::class)->orderBy('sort');
    }

    public function visit(): BelongsTo
    {
        return $this->belongsTo(Visit::class);
    }

    public function patient(): BelongsTo
    {
        return $this->belongsTo(Patient::class);
    }

    public function doctor(): BelongsTo
    {
        return $this->belongsTo(Doctor::class);
    }

    public function sale(): BelongsTo
    {
        return $this->belongsTo(PharmacySale::class, 'pharmacy_sale_id');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
