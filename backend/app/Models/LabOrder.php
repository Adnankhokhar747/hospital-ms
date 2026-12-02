<?php

namespace App\Models;

use App\Models\Concerns\BelongsToHospital;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class LabOrder extends Model
{
    use BelongsToHospital;

    protected $fillable = [
        'hospital_id', 'order_no', 'patient_id', 'referred_by_id', 'visit_id', 'order_date', 'gross', 'discount',
        'net_amount', 'paid_amount', 'referral_share', 'status', 'remarks', 'created_by', 'panel_id', 'public_token',
    ];

    protected static function booted(): void
    {
        // secret link for the patient's online report (QR code on the receipt / report)
        static::creating(function (self $o) {
            $o->public_token ??= \Illuminate\Support\Str::random(32);
        });
    }

    public function panel(): BelongsTo
    {
        return $this->belongsTo(Panel::class);
    }

    protected function casts(): array
    {
        return [
            'order_date' => 'date:Y-m-d',
            'gross' => 'decimal:2',
            'discount' => 'decimal:2',
            'net_amount' => 'decimal:2',
            'paid_amount' => 'decimal:2',
            'referral_share' => 'decimal:2',
        ];
    }

    public function patient(): BelongsTo
    {
        return $this->belongsTo(Patient::class);
    }

    public function referredBy(): BelongsTo
    {
        return $this->belongsTo(Doctor::class, 'referred_by_id');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function items(): HasMany
    {
        return $this->hasMany(LabOrderItem::class)->orderBy('id');
    }

    /** Order status follows its items. */
    public function refreshStatus(): void
    {
        if ($this->status === 'cancelled') {
            return;
        }
        $statuses = $this->items()->pluck('status');

        $this->status = match (true) {
            $statuses->isNotEmpty() && $statuses->every(fn ($s) => $s === 'verified') => 'completed',
            $statuses->contains(fn ($s) => in_array($s, ['resulted', 'verified'], true)) => 'in_progress',
            $statuses->contains('collected') => 'collected',
            default => 'pending',
        };
        $this->save();
    }
}
