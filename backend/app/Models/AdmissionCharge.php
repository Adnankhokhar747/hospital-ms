<?php

namespace App\Models;

use App\Models\Concerns\BelongsToHospital;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AdmissionCharge extends Model
{
    use BelongsToHospital;

    protected $fillable = ['hospital_id', 'admission_id', 'charge_date', 'category', 'description', 'qty', 'rate', 'amount',
        'ledger_entry_id', 'created_by'];

    protected function casts(): array
    {
        return ['charge_date' => 'date:Y-m-d', 'qty' => 'decimal:2', 'rate' => 'decimal:2', 'amount' => 'decimal:2'];
    }

    public function admission(): BelongsTo
    {
        return $this->belongsTo(Admission::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
