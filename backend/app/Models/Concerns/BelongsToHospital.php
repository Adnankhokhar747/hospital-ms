<?php

namespace App\Models\Concerns;

use App\Models\Hospital;
use App\Support\Tenant;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Every hospital-owned model uses this: queries are automatically limited to the
 * current hospital and new rows get the current hospital_id.
 */
trait BelongsToHospital
{
    public static function bootBelongsToHospital(): void
    {
        static::addGlobalScope('hospital', function (Builder $query) {
            if ($id = Tenant::id()) {
                $query->where($query->getModel()->getTable().'.hospital_id', $id);
            }
        });

        static::creating(function ($model) {
            if (! $model->hospital_id && Tenant::id()) {
                $model->hospital_id = Tenant::id();
            }
        });
    }

    public function hospital(): BelongsTo
    {
        return $this->belongsTo(Hospital::class);
    }
}
