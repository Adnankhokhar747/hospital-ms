<?php

namespace App\Models;

use App\Models\Concerns\BelongsToHospital;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** HRM. Mass assignment is open; controllers only pass validated / service-built arrays. */
class Employee extends Model
{
    use BelongsToHospital;

    protected $table = 'employees';

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return [
            'join_date' => 'date:Y-m-d',
            'leave_date' => 'date:Y-m-d',
            'dob' => 'date:Y-m-d',
            'basic_salary' => 'decimal:2',
        ];
    }

    public function department(): BelongsTo { return $this->belongsTo(Department::class); }
    public function user(): BelongsTo { return $this->belongsTo(User::class); }
    public function doctor(): BelongsTo { return $this->belongsTo(Doctor::class); }
    public function components(): HasMany { return $this->hasMany(EmployeeSalaryComponent::class); }
    public function attendances(): HasMany { return $this->hasMany(Attendance::class); }
    public function leaves(): HasMany { return $this->hasMany(LeaveRequest::class); }
    public function advances(): HasMany { return $this->hasMany(EmployeeAdvance::class); }
    public function payslips(): HasMany { return $this->hasMany(Payslip::class); }

    /** Basic + fixed allowances (per month). */
    public function monthlyGross(): float
    {
        return round((float) $this->basic_salary + (float) $this->components->where('type', 'allowance')->sum('amount'), 2);
    }
}
