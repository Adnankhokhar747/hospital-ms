<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Key/value settings of the platform owner (invoice header, bank details …). */
class PlatformSetting extends Model
{
    protected $primaryKey = 'key';
    public $incrementing = false;
    protected $keyType = 'string';
    protected $guarded = [];

    public const KEYS = ['company_name', 'address', 'phone', 'email', 'tax_number', 'bank_details', 'tax_percent', 'invoice_due_days', 'reminder_days', 'invoice_footer',
        'whatsapp', 'site_tagline', 'show_prices'];

    /** All settings with defaults filled in. */
    public static function values(): array
    {
        $rows = static::pluck('value', 'key')->all();
        $defaults = [
            'company_name' => 'HMS Platform', 'tax_percent' => '0', 'invoice_due_days' => '7', 'reminder_days' => '15',
            'invoice_footer' => 'Thank you for your business.', 'show_prices' => '0', // packages: 'contact us' unless switched on
        ];

        return collect(self::KEYS)->mapWithKeys(fn ($k) => [$k => $rows[$k] ?? $defaults[$k] ?? null])->all();
    }
}
