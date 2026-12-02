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
    ];

    protected function casts(): array
    {
        return [
            'modules' => 'array',
            'subscription_expires_at' => 'date:Y-m-d',
            'max_doctors' => 'integer',
            'max_patients' => 'integer',
            'max_employees' => 'integer',
            'max_users' => 'integer',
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

    public function hasModule(string $module): bool
    {
        return in_array($module, $this->modules ?? [], true);
    }

    public function isActive(): bool
    {
        if ($this->status !== 'active') {
            return false;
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
