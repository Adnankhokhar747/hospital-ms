<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Medical store. Mass assignment is open; controllers only pass validated / service-built arrays. */
class PurchaseItem extends Model
{
    protected $table = 'purchase_items';

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return [
            'expiry_date' => 'date:Y-m-d',
            'purchase_price' => 'decimal:2',
            'sale_price' => 'decimal:2',
            'line_total' => 'decimal:2',
        ];
    }

    public function medicine(): BelongsTo { return $this->belongsTo(Medicine::class); }
}
