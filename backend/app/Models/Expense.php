<?php

namespace App\Models;

use App\Models\Concerns\BelongsToHospital;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Mass assignment is open; controllers only pass validated arrays. */
class Expense extends Model
{
    use BelongsToHospital;

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return ['expense_date' => 'date:Y-m-d', 'amount' => 'decimal:2'];
    }

    public function category(): BelongsTo { return $this->belongsTo(ExpenseCategory::class, 'expense_category_id'); }
    public function creator(): BelongsTo { return $this->belongsTo(User::class, 'created_by'); }
}
