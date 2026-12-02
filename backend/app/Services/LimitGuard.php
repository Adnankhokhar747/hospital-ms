<?php

namespace App\Services;

use App\Models\Hospital;
use Illuminate\Validation\ValidationException;

/** Blocks creating doctors / patients / employees / users beyond the hospital's plan limits. */
class LimitGuard
{
    public static function check(Hospital $hospital, string $resource): void
    {
        $usage = $hospital->usage()[$resource] ?? null;

        if ($usage && $usage['limit'] !== null && $usage['used'] >= $usage['limit']) {
            throw ValidationException::withMessages([
                'limit' => "Your plan allows only {$usage['limit']} {$resource}. Contact the platform admin to increase the limit.",
            ]);
        }
    }
}
