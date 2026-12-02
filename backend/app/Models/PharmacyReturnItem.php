<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Medical store. Mass assignment is open; controllers only pass validated / service-built arrays. */
class PharmacyReturnItem extends Model
{
    protected $table = 'pharmacy_return_items';

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
        ];
    }

}
