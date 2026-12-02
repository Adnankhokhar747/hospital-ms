<?php

namespace App\Models;

use App\Models\Concerns\BelongsToHospital;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AssetMaintenance extends Model
{
    use BelongsToHospital;

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return ['service_date' => 'date:Y-m-d', 'next_due_date' => 'date:Y-m-d', 'cost' => 'decimal:2'];
    }

    public function asset(): BelongsTo { return $this->belongsTo(Asset::class); }
    public function expense(): BelongsTo { return $this->belongsTo(Expense::class); }
    public function creator(): BelongsTo { return $this->belongsTo(User::class, 'created_by'); }
}
