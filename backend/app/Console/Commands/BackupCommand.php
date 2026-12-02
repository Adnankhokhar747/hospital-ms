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
    protected $signature = 'hms:backup {--keep=14 : How many backups to keep}';

    protected $description = 'Back up the database to storage/app/backups';

    public function handle(): int
    {
        $dir = storage_path('app/backups');
        File::ensureDirectoryExists($dir);
        $stamp = now()->format('Y-m-d_His');
        $conn = config('database.default');
        $cfg = config("database.connections.{$conn}");

        if ($cfg['driver'] === 'sqlite') {
            $file = "{$dir}/hms-{$stamp}.sqlite";
            if (! File::copy($cfg['database'], $file)) {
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

        return self::SUCCESS;
    }
}
