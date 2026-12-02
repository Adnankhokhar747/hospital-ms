<?php

namespace App\Models;

use App\Models\Concerns\BelongsToHospital;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Medical store. Mass assignment is open; controllers only pass validated / service-built arrays. */
class PharmacySale extends Model
{
    use BelongsToHospital;

    protected $table = 'pharmacy_sales';

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return [
            'sale_date' => 'date:Y-m-d',
            'gross' => 'decimal:2',
            'discount' => 'decimal:2',
            'net_amount' => 'decimal:2',
            'paid_amount' => 'decimal:2',
            'cost_amount' => 'decimal:2',
            'returned_amount' => 'decimal:2',
        ];
    }

    public function patient(): BelongsTo { return $this->belongsTo(Patient::class); }
    public function doctor(): BelongsTo { return $this->belongsTo(Doctor::class); }
    public function items(): HasMany { return $this->hasMany(PharmacySaleItem::class)->orderBy('id'); }
    public function returns(): HasMany { return $this->hasMany(PharmacyReturn::class)->orderBy('id'); }
    public function creator(): BelongsTo { return $this->belongsTo(User::class, 'created_by'); }
    public function panel(): BelongsTo { return $this->belongsTo(Panel::class); }
}
