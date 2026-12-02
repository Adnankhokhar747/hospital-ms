<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Invoice from the platform to a hospital for its subscription (not tenant-scoped). */
class PlatformInvoice extends Model
{
    protected $guarded = ['id'];

    protected $appends = ['balance', 'is_overdue'];

    protected function casts(): array
    {
        return [
            'invoice_date' => 'date:Y-m-d', 'due_date' => 'date:Y-m-d', 'period_from' => 'date:Y-m-d', 'period_to' => 'date:Y-m-d',
            'amount' => 'decimal:2', 'discount' => 'decimal:2', 'tax_percent' => 'decimal:2', 'tax_amount' => 'decimal:2',
            'total' => 'decimal:2', 'paid_amount' => 'decimal:2', 'applied_at' => 'datetime',
        ];
    }

    public function hospital(): BelongsTo { return $this->belongsTo(Hospital::class); }
    public function plan(): BelongsTo { return $this->belongsTo(Plan::class); }
    public function payments(): HasMany { return $this->hasMany(PlatformPayment::class)->orderBy('payment_date')->orderBy('id'); }
    public function creator(): BelongsTo { return $this->belongsTo(User::class, 'created_by'); }

    public function getBalanceAttribute(): float
    {
        return $this->status === 'cancelled' ? 0.0 : round((float) $this->total - (float) $this->paid_amount, 2);
    }

    public function getIsOverdueAttribute(): bool
    {
        return in_array($this->status, ['unpaid', 'partial'], true) && $this->due_date && $this->due_date->lt(today());
    }
}
