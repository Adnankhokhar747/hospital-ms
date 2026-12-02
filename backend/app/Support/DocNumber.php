<?php

namespace App\Support;

use Illuminate\Database\QueryException;

/** Monthly running document numbers per hospital, e.g. PH-2612-00001. */
class DocNumber
{
    /** @param class-string<\Illuminate\Database\Eloquent\Model> $model (must be tenant-scoped) */
    public static function next(string $model, string $column, string $prefix, int $pad = 5): string
    {
        $prefix = $prefix.'-'.now()->format('ym').'-';
        $last = $model::where($column, 'like', $prefix.'%')->orderByDesc($column)->value($column);
        $n = $last ? ((int) substr($last, strlen($prefix))) + 1 : 1;

        return $prefix.str_pad((string) $n, $pad, '0', STR_PAD_LEFT);
    }

    /** Run $fn (which creates the numbered row) and retry if two users took the same number at once. */
    public static function retry(callable $fn, int $times = 3): mixed
    {
        for ($attempt = 1; ; $attempt++) {
            try {
                return $fn();
            } catch (QueryException $e) {
                if ($attempt >= $times || ! str_contains(strtolower($e->getMessage()), 'unique')) {
                    throw $e;
                }
            }
        }
    }
}
