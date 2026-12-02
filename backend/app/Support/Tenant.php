<?php

namespace App\Support;

use App\Models\Hospital;

/** Holds the hospital of the current request (set by EnsureHospitalAccess middleware). */
class Tenant
{
    protected static ?Hospital $hospital = null;

    public static function set(?Hospital $hospital): void
    {
        static::$hospital = $hospital;
    }

    public static function get(): ?Hospital
    {
        return static::$hospital;
    }

    public static function id(): ?int
    {
        return static::$hospital?->id;
    }
}
