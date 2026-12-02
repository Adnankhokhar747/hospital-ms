<?php

namespace App\Models;

use App\Models\Concerns\BelongsToHospital;
use Illuminate\Database\Eloquent\Model;

/** HRM. Mass assignment is open; controllers only pass validated / service-built arrays. */
class LeaveType extends Model
{
    use BelongsToHospital;

    protected $table = 'leave_types';

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return [
            'is_paid' => 'boolean',
            'is_active' => 'boolean',
        ];
    }

}
