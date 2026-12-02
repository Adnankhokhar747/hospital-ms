<?php

namespace App\Models;

use App\Models\Concerns\BelongsToHospital;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** HRM. Mass assignment is open; controllers only pass validated / service-built arrays. */
class EmployeeAdvance extends Model
{
    use BelongsToHospital;

    protected $table = 'employee_advances';

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return [
            'advance_date' => 'date:Y-m-d',
            'amount' => 'decimal:2',
            'installment' => 'decimal:2',
        ];
    }

    public function employee(): BelongsTo { return $this->belongsTo(Employee::class); }
    public function creator(): BelongsTo { return $this->belongsTo(User::class, 'created_by'); }
}
