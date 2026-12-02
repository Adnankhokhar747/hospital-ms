<?php

namespace App\Models;

use App\Models\Concerns\BelongsToHospital;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** HRM. Mass assignment is open; controllers only pass validated / service-built arrays. */
class Department extends Model
{
    use BelongsToHospital;

    protected $table = 'departments';

    protected $guarded = ['id'];

    public function employees(): HasMany { return $this->hasMany(Employee::class); }
}
