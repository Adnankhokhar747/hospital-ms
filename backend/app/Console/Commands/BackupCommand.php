<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\File;
use Symfony\Component\Process\Process;

/**
 * Database backup to storage/app/backups (scheduled daily, see routes/console.php).
 * SQLite: file copy. MySQL: mysqldump (must be installed on the server), gzipped.
 */
class BackupCommand extends Command
{
    protected $signature = 'hms:backup {--keep=14 : How many backups to keep} {--copy-to= : Also copy the backup to this folder (USB / second drive)} {--if-older= : Skip when the newest backup is younger than this many hours}';

    protected $description = 'Back up the database to storage/app/backups';

    public function handle(): int
    {
        $dir = config('hms.backup.path') ?: storage_path('app/backups');
        File::ensureDirectoryExists($dir);
        $stamp = now()->format('Y-m-d_His');
        if ($hours = (float) $this->option('if-older')) {
            $newest = collect(File::files($dir))->filter(fn ($f) => str_starts_with($f->getFilename(), 'hms-'))->max(fn ($f) => $f->getMTime());
            if ($newest && $newest > time() - $hours * 3600) {
                $this->line('Recent backup exists; skipped.');

                return self::SUCCESS;
            }
        }
        $conn = config('database.default');
        $cfg = config("database.connections.{$conn}");

        if ($cfg['driver'] === 'sqlite') {
            $file = "{$dir}/hms-{$stamp}.sqlite";
            // VACUUM INTO makes a consistent copy even while others write (WAL mode); plain copy as fallback
            try {
                \Illuminate\Support\Facades\DB::statement('VACUUM INTO ?', [$file]);
            } catch (\Throwable) {
                @unlink($file);
            }
            if (! is_file($file) && ! File::copy($cfg['database'], $file)) {
                $this->error('Could not copy the SQLite database.');

                return self::FAILURE;
            }
        } elseif (in_array($cfg['driver'], ['mysql', 'mariadb'])) {
            $file = "{$dir}/hms-{$stamp}.sql.gz";
            $process = Process::fromShellCommandline(
                'mysqldump --single-transaction --quick --routines --no-tablespaces -h "$H" -P "$P" -u "$U" "$D" | gzip > "$F"',
                null,
                ['H' => $cfg['host'], 'P' => (string) $cfg['port'], 'U' => $cfg['username'], 'D' => $cfg['database'], 'F' => $file, 'MYSQL_PWD' => (string) $cfg['password']],
            );
            $process->setTimeout(3600)->run();
            if (! $process->isSuccessful() || filesize($file) < 100) {
                @unlink($file);
                $this->error('mysqldump failed: '.trim($process->getErrorOutput()));

                return self::FAILURE;
            }
        } else {
            $this->error("Backup not supported for driver {$cfg['driver']}.");

            return self::FAILURE;
        }

        // rotate
        $files = collect(File::files($dir))->filter(fn ($f) => str_starts_with($f->getFilename(), 'hms-'))
            ->sortByDesc(fn ($f) => $f->getMTime())->values();
        $files->slice(max(1, (int) $this->option('keep')))->each(fn ($f) => File::delete($f->getPathname()));

        $this->info('Backup saved: '.$file.' ('.round(filesize($file) / 1024).' KB)');

        // second copy on another drive / USB, if one is set and plugged in
        $copyTo = $this->option('copy-to') ?: config('hms.backup.copy_to');
        if ($copyTo) {
            if (is_dir($copyTo) || @mkdir($copyTo, 0777, true)) {
                File::copy($file, rtrim($copyTo, '\\/').DIRECTORY_SEPARATOR.basename($file))
                    ? $this->info("Copied to {$copyTo}")
                    : $this->warn("Could not copy to {$copyTo}");
                collect(File::files($copyTo))->filter(fn ($f) => str_starts_with($f->getFilename(), 'hms-'))
                    ->sortByDesc(fn ($f) => $f->getMTime())->values()->slice(max(1, (int) $this->option('keep')))
                    ->each(fn ($f) => File::delete($f->getPathname()));
            } else {
                $this->warn("Backup copy folder {$copyTo} is not available (USB not plugged in?).");
            }
        }

        return self::SUCCESS;
    }
}
