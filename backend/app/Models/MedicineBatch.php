<?php

namespace App\Models;

use App\Models\Concerns\BelongsToHospital;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Medical store. Mass assignment is open; controllers only pass validated / service-built arrays. */
class MedicineBatch extends Model
{
    use BelongsToHospital;

    protected $table = 'medicine_batches';

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return [
            'expiry_date' => 'date:Y-m-d',
            'purchase_price' => 'decimal:2',
            'sale_price' => 'decimal:2',
            'qty' => 'integer',
        ];
    }

    public function medicine(): BelongsTo { return $this->belongsTo(Medicine::class); }
}
