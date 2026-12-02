<?php

namespace App\Models;

use App\Models\Concerns\BelongsToHospital;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Medical store. Mass assignment is open; controllers only pass validated / service-built arrays. */
class Medicine extends Model
{
    use BelongsToHospital;

    protected $table = 'medicines';

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return [
            'purchase_price' => 'decimal:2',
            'sale_price' => 'decimal:2',
            'is_active' => 'boolean',
        ];
    }

    public function batches(): HasMany { return $this->hasMany(MedicineBatch::class); }
}
