<?php

namespace App\Console\Commands;

use App\Services\LicenseService;
use Illuminate\Console\Command;

/**
 * Provider side, once: makes the RSA key pair used to sign offline licenses.
 * The public key (resources/license/public.pem) ships with the app; the private key must stay
 * on the platform server only — keep a safe copy, without it no new license can be issued.
 */
class LicenseKeysCommand extends Command
{
    protected $signature = 'hms:license-keys {--force : Replace existing keys (every license issued before stops working)}';

    protected $description = 'Create the key pair that signs offline licenses (provider / platform server only)';

    public function handle(LicenseService $license): int
    {
        if ($license->hasPrivateKey() && ! $this->option('force')) {
            $this->error('Keys already exist: '.config('hms.license.private_key'));
            $this->line('Use --force only if the private key is lost; all old licenses will then be invalid.');

            return self::FAILURE;
        }
        $license->generateKeys();
        $this->info('Private key (keep secret, back it up): '.config('hms.license.private_key'));
        $this->info('Public key (commit it, ships with every install): '.config('hms.license.public_key'));
        $this->warn('Rebuild the offline package so installs get the new public key.');

        return self::SUCCESS;
    }
}
