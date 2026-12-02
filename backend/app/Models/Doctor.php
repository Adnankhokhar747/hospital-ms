<?php

namespace App\Models;

use App\Models\Concerns\BelongsToHospital;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Doctor extends Model
{
    use BelongsToHospital;

    protected $fillable = [
        'hospital_id', 'user_id', 'name', 'specialization', 'qualification', 'phone', 'room_no', 'type',
        'consultation_fee', 'followup_fee', 'followup_days', 'opd_share_type', 'opd_share_value',
        'referral_share_type', 'referral_share_value', 'lab_share_type', 'lab_share_value', 'daily_token_limit', 'is_active',
    ];

    protected function casts(): array
    {
        return [
            'consultation_fee' => 'decimal:2',
            'followup_fee' => 'decimal:2',
            'opd_share_value' => 'decimal:2',
            'referral_share_value' => 'decimal:2',
            'lab_share_value' => 'decimal:2',
            'is_active' => 'boolean',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function visits(): HasMany
    {
        return $this->hasMany(Visit::class);
    }

    /** Share on an amount: percent of it, or a fixed amount (never more than the amount). */
    public static function calcShare(string $type, float $value, float $amount): float
    {
        $share = $type === 'fixed' ? $value : $amount * $value / 100;

        return round(min(max($share, 0), max($amount, 0)), 2);
    }

    /** "Dr. Name" without doubling the title when the name already has it. */
    public function displayName(): string
    {
        return preg_match('/^dr\.?\s/i', $this->name) ? $this->name : "Dr. {$this->name}";
    }
}
