<?php

namespace App\Console\Commands;

use App\Models\User;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Validator;

/** Production setup: creates (or resets) the platform super admin without any demo data. */
class InstallCommand extends Command
{
    protected $signature = 'hms:install {--email= : Super admin email} {--name=Platform Admin} {--password= : At least 8 characters}';

    protected $description = 'Create the platform super admin for a fresh production install';

    public function handle(): int
    {
        $email = $this->option('email') ?: $this->ask('Super admin email');
        $password = $this->option('password') ?: $this->secret('Password (min 8 characters)');
        $name = $this->option('name');

        $v = Validator::make(compact('email', 'password', 'name'), [
            'email' => ['required', 'email'],
            'password' => ['required', 'string', 'min:8'],
            'name' => ['required', 'string', 'max:100'],
        ]);
        if ($v->fails()) {
            foreach ($v->errors()->all() as $e) {
                $this->error($e);
            }

            return self::FAILURE;
        }

        $existing = User::where('email', $email)->first();
        if ($existing && $existing->role !== 'super_admin') {
            $this->error('That email belongs to a hospital user. Use another email.');

            return self::FAILURE;
        }

        User::updateOrCreate(['email' => $email], [
            'name' => $name, 'password' => $password, 'role' => 'super_admin', 'hospital_id' => null, 'is_active' => true,
        ]);
        $this->info(($existing ? 'Super admin password reset: ' : 'Super admin created: ').$email);
        $this->line('Log in, then add hospitals from Platform → Hospitals.');

        return self::SUCCESS;
    }
}
