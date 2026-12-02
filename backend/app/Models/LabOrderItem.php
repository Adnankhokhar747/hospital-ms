<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class LabOrderItem extends Model
{
    protected $fillable = [
        'lab_order_id', 'lab_test_id', 'test_name', 'category', 'sample_type', 'price', 'status',
        'collected_at', 'collected_by', 'resulted_at', 'resulted_by', 'verified_at', 'verified_by', 'remarks',
    ];

    protected function casts(): array
    {
        return [
            'price' => 'decimal:2',
            'collected_at' => 'datetime',
            'resulted_at' => 'datetime',
            'verified_at' => 'datetime',
        ];
    }

    public function order(): BelongsTo
    {
        return $this->belongsTo(LabOrder::class, 'lab_order_id');
    }

    public function test(): BelongsTo
    {
        return $this->belongsTo(LabTest::class, 'lab_test_id');
    }

    public function results(): HasMany
    {
        return $this->hasMany(LabResult::class)->orderBy('sort_order')->orderBy('id');
    }

    public function resultedByUser(): BelongsTo
    {
        return $this->belongsTo(User::class, 'resulted_by');
    }

    public function verifiedByUser(): BelongsTo
    {
        return $this->belongsTo(User::class, 'verified_by');
    }
}
