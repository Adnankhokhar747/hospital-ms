<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Platform subscription plan (not tenant-scoped). */
class Plan extends Model
{
    protected $guarded = ['id'];

    protected function casts(): array
    {
        return [
            'modules' => 'array', 'price' => 'decimal:2', 'is_active' => 'boolean', 'billing_months' => 'integer',
            'max_doctors' => 'integer', 'max_patients' => 'integer', 'max_employees' => 'integer', 'max_users' => 'integer',
        ];
    }

    public function hospitals(): HasMany { return $this->hasMany(Hospital::class); }
}
