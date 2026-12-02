<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class LabTestParameter extends Model
{
    protected $fillable = [
        'lab_test_id', 'name', 'unit', 'result_type', 'min_value', 'max_value', 'female_min', 'female_max',
        'normal_text', 'options', 'sort_order',
    ];

    protected function casts(): array
    {
        return [
            'min_value' => 'float',
            'max_value' => 'float',
            'female_min' => 'float',
            'female_max' => 'float',
        ];
    }

    public function test(): BelongsTo
    {
        return $this->belongsTo(LabTest::class, 'lab_test_id');
    }

    /** [min, max] for this patient's gender. */
    public function rangeFor(?string $gender): array
    {
        if ($gender === 'female' && ($this->female_min !== null || $this->female_max !== null)) {
            return [$this->female_min, $this->female_max];
        }

        return [$this->min_value, $this->max_value];
    }

    public function rangeText(?string $gender): ?string
    {
        if ($this->normal_text) {
            return $this->normal_text;
        }
        [$min, $max] = $this->rangeFor($gender);
        $fmt = fn ($v) => rtrim(rtrim(number_format((float) $v, 3, '.', ''), '0'), '.');

        return match (true) {
            $min !== null && $max !== null => $fmt($min).' - '.$fmt($max),
            $min !== null => '> '.$fmt($min),
            $max !== null => '< '.$fmt($max),
            default => null,
        };
    }

    /** 'L', 'H' or null. Non-numeric values are not flagged. */
    public function flagFor(?string $value, ?string $gender): ?string
    {
        if ($this->result_type !== 'numeric' || $value === null || ! is_numeric(trim($value))) {
            return null;
        }
        [$min, $max] = $this->rangeFor($gender);
        $v = (float) $value;

        return match (true) {
            $min !== null && $v < $min => 'L',
            $max !== null && $v > $max => 'H',
            default => null,
        };
    }
}
