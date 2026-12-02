<?php

namespace App\Models;

use App\Models\Concerns\BelongsToHospital;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** HRM. Mass assignment is open; controllers only pass validated / service-built arrays. */
class LeaveRequest extends Model
{
    use BelongsToHospital;

    protected $table = 'leave_requests';

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return [
            'from_date' => 'date:Y-m-d',
            'to_date' => 'date:Y-m-d',
            'days' => 'float',
            'decided_at' => 'datetime',
        ];
    }

    public function employee(): BelongsTo { return $this->belongsTo(Employee::class); }
    public function leaveType(): BelongsTo { return $this->belongsTo(LeaveType::class); }
    public function decider(): BelongsTo { return $this->belongsTo(User::class, 'decided_by'); }
    public function creator(): BelongsTo { return $this->belongsTo(User::class, 'created_by'); }
}
