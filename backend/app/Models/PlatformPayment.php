<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class PlatformPayment extends Model
{
    protected $guarded = ['id'];

    protected function casts(): array
    {
        return ['payment_date' => 'date:Y-m-d', 'amount' => 'decimal:2'];
    }

    public function invoice(): BelongsTo { return $this->belongsTo(PlatformInvoice::class, 'platform_invoice_id'); }
    public function hospital(): BelongsTo { return $this->belongsTo(Hospital::class); }
    public function creator(): BelongsTo { return $this->belongsTo(User::class, 'created_by'); }
}
