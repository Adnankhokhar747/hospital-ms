<?php

namespace App\Models;

use App\Models\Concerns\BelongsToHospital;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Medical store. Mass assignment is open; controllers only pass validated / service-built arrays. */
class PharmacyReturn extends Model
{
    use BelongsToHospital;

    protected $table = 'pharmacy_returns';

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return [
            'return_date' => 'date:Y-m-d',
            'amount' => 'decimal:2',
            'refund_amount' => 'decimal:2',
            'cost_amount' => 'decimal:2',
        ];
    }

    public function sale(): BelongsTo { return $this->belongsTo(PharmacySale::class, 'pharmacy_sale_id'); }
    public function items(): HasMany { return $this->hasMany(PharmacyReturnItem::class); }
    public function creator(): BelongsTo { return $this->belongsTo(User::class, 'created_by'); }
}
