<?php

use App\Services\BillingService;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// Daily database backup (needs the scheduler: `* * * * * php artisan schedule:run` in cron)
if (config('hms.mode') === 'offline') {
    // a clinic PC is often off at night: every hour, back up if the last backup is older than 12 hours
    Schedule::command('hms:backup --if-older=12 --keep=30')->hourly()->withoutOverlapping();
} else {
    Schedule::command('hms:backup')->dailyAt('02:00')->withoutOverlapping();
}

// Renewal invoices for hospitals whose subscription ends within the reminder window (platform setting)
Artisan::command('hms:billing', function (BillingService $billing) {
    $made = $billing->generateDue();
    $this->info($made ? 'Invoices created: '.implode(', ', $made) : 'No renewal invoices due.');
})->purpose('Create subscription renewal invoices that are due');
Schedule::command('hms:billing')->dailyAt('06:00')->withoutOverlapping();
