# Restore the database from a backup in data\backups (or a file you give).
# The current database is saved first as data\backups\hms-before-restore-<time>.sqlite.
param([string]$File = '')

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Data = Join-Path $Root 'data'
$Db = Join-Path $Data 'hms.sqlite'

if (-not $File) {
    $list = @(Get-ChildItem (Join-Path $Data 'backups') -Filter 'hms-*.sqlite' | Sort-Object LastWriteTime -Descending | Select-Object -First 20)
    if (-not $list.Count) { Write-Host 'No backups found in data\backups.'; Read-Host 'Press Enter'; exit 1 }
    Write-Host 'Backups (newest first):'
    for ($i = 0; $i -lt $list.Count; $i++) {
        Write-Host ('  {0,2}. {1}   {2:dd-MMM-yyyy HH:mm}   {3:N0} KB' -f ($i + 1), $list[$i].Name, $list[$i].LastWriteTime, ($list[$i].Length / 1KB))
    }
    $n = Read-Host 'Number to restore (Enter = cancel)'
    if (-not $n) { exit 0 }
    $File = $list[[int]$n - 1].FullName
}
if (-not (Test-Path $File)) { Write-Host "File not found: $File"; exit 1 }

Write-Host ''
Write-Host "Restore $File ?" -ForegroundColor Yellow
Write-Host 'Everything entered after that backup will be gone (the current database is saved first).'
if ((Read-Host 'Type YES to continue') -ne 'YES') { exit 0 }

& (Join-Path $Root 'Stop HMS.bat') | Out-Null
if (Test-Path $Db) { Copy-Item $Db (Join-Path $Data ('backups\hms-before-restore-' + (Get-Date -Format 'yyyy-MM-dd_HHmmss') + '.sqlite')) }
Remove-Item "$Db-wal", "$Db-shm" -ErrorAction SilentlyContinue
Copy-Item $File $Db -Force

Push-Location (Join-Path $Root 'app')
& (Join-Path $Root 'php\php.exe') -c (Join-Path $Root 'php\php.ini') artisan migrate --force --no-interaction
Pop-Location
& (Join-Path $Root 'Start HMS.bat') | Out-Null
Write-Host 'Restored and started.' -ForegroundColor Green
Read-Host 'Press Enter to close'
