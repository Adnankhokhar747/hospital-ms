<?php

namespace App\Models;

use App\Models\Concerns\BelongsToHospital;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** HRM. Mass assignment is open; controllers only pass validated / service-built arrays. */
class Payslip extends Model
{
    use BelongsToHospital;

    protected $table = 'payslips';

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return [
            'allowances' => 'array',
            'fixed_deductions' => 'array',
            'payable_days' => 'float',
            'paid_leave_days' => 'float',
            'unpaid_leave_days' => 'float',
            'basic' => 'decimal:2',
            'total_allowances' => 'decimal:2',
            'bonus' => 'decimal:2',
            'gross' => 'decimal:2',
            'attendance_deduction' => 'decimal:2',
            'late_deduction' => 'decimal:2',
            'advance_deduction' => 'decimal:2',
            'other_deduction' => 'decimal:2',
            'total_deductions' => 'decimal:2',
            'net' => 'decimal:2',
            'paid_date' => 'date:Y-m-d',
        ];
    }

    public function run(): BelongsTo { return $this->belongsTo(PayrollRun::class, 'payroll_run_id'); }
    public function employee(): BelongsTo { return $this->belongsTo(Employee::class); }
    public function payer(): BelongsTo { return $this->belongsTo(User::class, 'paid_by'); }
}
