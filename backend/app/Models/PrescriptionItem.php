<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class PrescriptionItem extends Model
{
    public $timestamps = false;

    protected $fillable = ['prescription_id', 'medicine_id', 'name', 'dose', 'days', 'instructions', 'qty', 'sort'];

    protected function casts(): array
    {
        return ['days' => 'integer', 'qty' => 'integer'];
    }

    public function prescription(): BelongsTo
    {
        return $this->belongsTo(Prescription::class);
    }

    public function medicine(): BelongsTo
    {
        return $this->belongsTo(Medicine::class);
    }
}
