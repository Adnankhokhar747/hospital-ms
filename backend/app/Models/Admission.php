<?php

namespace App\Models;

use App\Models\Concerns\BelongsToHospital;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/** Indoor (IPD) admission. */
class Admission extends Model
{
    use BelongsToHospital;

    protected $fillable = ['hospital_id', 'admission_no', 'patient_id', 'doctor_id', 'referred_by_id', 'bed_id', 'panel_id',
        'admitted_at', 'discharged_at', 'status', 'reason', 'provisional_diagnosis', 'attendant_name', 'attendant_relation',
        'attendant_phone', 'discharge_type', 'final_diagnosis', 'treatment', 'investigations', 'condition', 'discharge_medicines',
        'discharge_advice', 'follow_up_date', 'discount', 'created_by', 'discharged_by'];

    protected function casts(): array
    {
        return [
            'admitted_at' => 'datetime:Y-m-d H:i',
            'discharged_at' => 'datetime:Y-m-d H:i',
            'follow_up_date' => 'date:Y-m-d',
            'discount' => 'decimal:2',
        ];
    }

    public function patient(): BelongsTo
    {
        return $this->belongsTo(Patient::class);
    }

    public function doctor(): BelongsTo
    {
        return $this->belongsTo(Doctor::class);
    }

    public function referredBy(): BelongsTo
    {
        return $this->belongsTo(Doctor::class, 'referred_by_id');
    }

    public function bed(): BelongsTo
    {
        return $this->belongsTo(Bed::class);
    }

    public function panel(): BelongsTo
    {
        return $this->belongsTo(Panel::class);
    }

    public function beds(): HasMany
    {
        return $this->hasMany(AdmissionBed::class)->orderBy('from_at')->orderBy('id');
    }

    public function charges(): HasMany
    {
        return $this->hasMany(AdmissionCharge::class)->orderBy('charge_date')->orderBy('id');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function discharger(): BelongsTo
    {
        return $this->belongsTo(User::class, 'discharged_by');
    }

    /** Days charged for a bed stay: calendar days between the two dates, minimum 1 (same-day stay = 1 day). */
    public static function stayDays(Carbon $from, ?Carbon $to = null): int
    {
        $to ??= now();

        return max(1, (int) $from->copy()->startOfDay()->diffInDays($to->copy()->startOfDay()));
    }
}
