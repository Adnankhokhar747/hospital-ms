<?php

namespace App\Models;

use App\Models\Concerns\BelongsToHospital;
use Illuminate\Database\Eloquent\Model;

/** HRM. Mass assignment is open; controllers only pass validated / service-built arrays. */
class Holiday extends Model
{
    use BelongsToHospital;

    protected $table = 'holidays';

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return [
            'date' => 'date:Y-m-d',
        ];
    }

}
