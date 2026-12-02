<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Medical store. Mass assignment is open; controllers only pass validated / service-built arrays. */
class PharmacySaleItem extends Model
{
    protected $table = 'pharmacy_sale_items';

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return [
            'expiry_date' => 'date:Y-m-d',
            'unit_price' => 'decimal:2',
            'unit_cost' => 'decimal:2',
            'line_total' => 'decimal:2',
            'qty' => 'integer',
            'returned_qty' => 'integer',
        ];
    }

    public function sale(): BelongsTo { return $this->belongsTo(PharmacySale::class, 'pharmacy_sale_id'); }
    public function batch(): BelongsTo { return $this->belongsTo(MedicineBatch::class, 'batch_id'); }
}
