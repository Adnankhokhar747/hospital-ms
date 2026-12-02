<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Fixed monthly allowance or deduction of one employee (scoped through the employee). */
class EmployeeSalaryComponent extends Model
{
    protected $guarded = ['id'];

    protected function casts(): array
    {
        return ['amount' => 'decimal:2'];
    }
}
