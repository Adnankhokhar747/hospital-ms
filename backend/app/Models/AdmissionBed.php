<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AdmissionBed extends Model
{
    public $timestamps = false;

    protected $fillable = ['admission_id', 'bed_id', 'from_at', 'to_at', 'rate'];

    protected function casts(): array
    {
        return ['from_at' => 'datetime:Y-m-d H:i', 'to_at' => 'datetime:Y-m-d H:i', 'rate' => 'decimal:2'];
    }

    public function bed(): BelongsTo
    {
        return $this->belongsTo(Bed::class);
    }
}
