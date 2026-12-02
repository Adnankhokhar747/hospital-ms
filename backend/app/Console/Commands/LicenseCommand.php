<?php

namespace App\Console\Commands;

use App\Models\Hospital;
use App\Services\LicenseService;
use Illuminate\Console\Command;
use Illuminate\Validation\ValidationException;

/** Offline install: show license status, or install a key from a file (also works when nobody can log in). */
class LicenseCommand extends Command
{
    protected $signature = 'hms:license {file? : Path of a license key file to install}';

    protected $description = 'Show the offline license, or install a new license key from a file';

    public function handle(LicenseService $license): int
    {
        if ($file = $this->argument('file')) {
            if (! is_file($file)) {
                $this->error("File not found: {$file}");

                return self::FAILURE;
            }
            if (! Hospital::exists()) {
                $this->error('Not activated yet. Open the system in a browser and activate it with this key (it also creates the admin login).');

                return self::FAILURE;
            }
            try {
                $lic = $license->install(file_get_contents($file));
            } catch (ValidationException $e) {
                $this->error(collect($e->errors())->flatten()->first());

                return self::FAILURE;
            }
            $this->info("License installed. Valid till {$lic['expires']}.");
        }

        $s = $license->status();
        $this->line('Mode:       '.config('hms.mode'));
        $this->line('Install ID: '.$s['install_id']);
        $this->line('Status:     '.$s['status'].($s['message'] ? ' — '.$s['message'] : ''));
        if ($l = $s['license']) {
            $this->line("Hospital:   {$l['hospital']['name']} ({$l['hospital']['code']})");
            $this->line("Expires:    {$l['expires']}".(isset($s['days_left']) && $s['days_left'] >= 0 ? " ({$s['days_left']} days left)" : ''));
            $this->line('Modules:    '.implode(', ', $l['modules']));
        }

        return self::SUCCESS;
    }
}
