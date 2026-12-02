<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Hospital extends Model
{
    protected $fillable = [
        'name', 'code', 'phone', 'email', 'address', 'logo_path', 'status',
        'subscription_expires_at', 'modules', 'max_doctors', 'max_patients',
        'max_employees', 'max_users', 'notes',
        'plan_id', 'billing_price', 'billing_months', 'subscription_started_at', 'settings',
    ];

    /** Hospital-level preferences the hospital admin controls (slips, idle logout). */
    public const SETTING_DEFAULTS = [
        'slip_language' => 'en', // en | ur | both
        'slip_footer' => null,
        'idle_minutes' => 30, // auto logout after inactivity, 0 = never
    ];

    public function setting(string $key): mixed
    {
        return ($this->settings ?? [])[$key] ?? self::SETTING_DEFAULTS[$key] ?? null;
    }

    public function allSettings(): array
    {
        return array_merge(self::SETTING_DEFAULTS, array_intersect_key($this->settings ?? [], self::SETTING_DEFAULTS));
    }

    protected function casts(): array
    {
        return [
            'modules' => 'array',
            'settings' => 'array',
            'subscription_expires_at' => 'date:Y-m-d',
            'max_doctors' => 'integer',
            'max_patients' => 'integer',
            'max_employees' => 'integer',
            'max_users' => 'integer',
            'billing_price' => 'decimal:2',
            'billing_months' => 'integer',
            'subscription_started_at' => 'date:Y-m-d',
        ];
    }

    public function users(): HasMany
    {
        return $this->hasMany(User::class);
    }

    public function doctors(): HasMany
    {
        return $this->hasMany(Doctor::class);
    }

    public function patients(): HasMany
    {
        return $this->hasMany(Patient::class);
    }

    public function plan(): \Illuminate\Database\Eloquent\Relations\BelongsTo
    {
        return $this->belongsTo(Plan::class);
    }

    public function invoices(): HasMany
    {
        return $this->hasMany(PlatformInvoice::class);
    }

    /** Days until the subscription ends (negative = expired, null = never expires). */
    public function daysLeft(): ?int
    {
        return $this->subscription_expires_at ? (int) today()->diffInDays($this->subscription_expires_at, false) : null;
    }

    /** Price charged per billing cycle: agreed price, else the plan's price. */
    public function cyclePrice(): float
    {
        return (float) ($this->billing_price ?? $this->plan?->price ?? 0);
    }

    public function hasModule(string $module): bool
    {
        return in_array($module, $this->modules ?? [], true);
    }

    public function isActive(): bool
    {
        if ($this->status !== 'active') {
            return false;
        }
        if (\App\Services\LicenseService::offline()) {
            return app(\App\Services\LicenseService::class)->usable();
        }

        return ! $this->subscription_expires_at || ! $this->subscription_expires_at->endOfDay()->isPast();
    }

    /** Current usage vs limits (limit null = unlimited). */
    public function usage(): array
    {
        return [
            'doctors' => [
                'used' => Doctor::withoutGlobalScopes()->where('hospital_id', $this->id)->where('type', 'internal')->count(),
                'limit' => $this->max_doctors,
            ],
            'patients' => [
                'used' => Patient::withoutGlobalScopes()->where('hospital_id', $this->id)->count(),
                'limit' => $this->max_patients,
            ],
            'employees' => [
                // Only working staff count; resigned / terminated employees free their slot.
                'used' => \Illuminate\Support\Facades\Schema::hasTable('employees')
                    ? \Illuminate\Support\Facades\DB::table('employees')->where('hospital_id', $this->id)->where('status', 'active')->count()
                    : 0,
                'limit' => $this->max_employees,
            ],
            'users' => [
                'used' => User::where('hospital_id', $this->id)->count(),
                'limit' => $this->max_users,
            ],
        ];
    }
}
