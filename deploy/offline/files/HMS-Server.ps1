# HMS offline server: keeps nginx + 4 PHP FastCGI workers running and runs the Laravel scheduler
# every minute (backups). Started at boot by the "HMS Server" scheduled task (as SYSTEM), or by
# "Start HMS.bat". Stop with "Stop HMS.bat".
param([int]$Workers = 4)

$ErrorActionPreference = 'Continue'
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Php = Join-Path $Root 'php'
$App = Join-Path $Root 'app'
$Data = Join-Path $Root 'data'
$Nginx = Join-Path $Root 'nginx'
$Log = Join-Path $Data 'logs\server.log'
New-Item -ItemType Directory -Force -Path (Join-Path $Data 'logs') | Out-Null

function Write-Log($msg) {
    try { Add-Content -Path $Log -Value ((Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + '  ' + $msg) } catch { }
}

function Stop-Leftovers {
    Get-Process php-cgi, nginx -ErrorAction SilentlyContinue | Where-Object {
        try { $_.Path -and $_.Path.StartsWith($Root, [StringComparison]::OrdinalIgnoreCase) } catch { $false }
    } | Stop-Process -Force -ErrorAction SilentlyContinue
}

# one copy only
$lock = Join-Path $Data 'server.pid'
if (Test-Path $lock) {
    $old = Get-Content $lock -ErrorAction SilentlyContinue
    if ($old -and (Get-Process -Id $old -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -like 'powershell*' })) {
        Write-Log "Already running (pid $old); exiting."
        exit 0
    }
}
Set-Content -Path $lock -Value $PID
Remove-Item (Join-Path $Data 'stop.flag') -ErrorAction SilentlyContinue

Stop-Leftovers
# php-cgi on Windows exits after PHP_FCGI_MAX_REQUESTS requests; the loop below restarts it
$env:PHP_FCGI_MAX_REQUESTS = '5000'
$env:PHP_FCGI_CHILDREN = '0'

$cgi = @{}
$nginxProc = $null
$lastMinute = ''
Write-Log "Starting HMS server ($Workers PHP workers)."

while ($true) {
    if (Test-Path (Join-Path $Data 'stop.flag')) { break }

    for ($i = 1; $i -le $Workers; $i++) {
        $port = 9100 + $i
        $p = $cgi[$port]
        if (-not $p -or $p.HasExited) {
            $cgi[$port] = Start-Process -FilePath (Join-Path $Php 'php-cgi.exe') `
                -ArgumentList @('-b', "127.0.0.1:$port", '-c', ('"' + (Join-Path $Php 'php.ini') + '"')) `
                -WorkingDirectory $App -WindowStyle Hidden -PassThru
            if ($p) { Write-Log "PHP worker $port restarted." }
        }
    }

    if (-not $nginxProc -or $nginxProc.HasExited) {
        if ($nginxProc) { Write-Log 'nginx stopped; restarting.' }
        Get-Process nginx -ErrorAction SilentlyContinue | Where-Object {
            try { $_.Path.StartsWith($Root, [StringComparison]::OrdinalIgnoreCase) } catch { $false }
        } | Stop-Process -Force -ErrorAction SilentlyContinue
        $nginxProc = Start-Process -FilePath (Join-Path $Nginx 'nginx.exe') -ArgumentList @('-p', ('"' + $Nginx + '"')) `
            -WorkingDirectory $Nginx -WindowStyle Hidden -PassThru
        Start-Sleep -Seconds 1
        if ($nginxProc.HasExited) { Write-Log 'nginx could not start (is the port used by another program?). See data\logs\nginx-error.log' }
    }

    # Laravel scheduler once a minute (hourly backup check, etc.)
    $minute = Get-Date -Format 'yyyyMMddHHmm'
    if ($minute -ne $lastMinute) {
        $lastMinute = $minute
        Start-Process -FilePath (Join-Path $Php 'php.exe') `
            -ArgumentList @('-c', ('"' + (Join-Path $Php 'php.ini') + '"'), ('"' + (Join-Path $App 'artisan') + '"'), 'schedule:run') `
            -WorkingDirectory $App -WindowStyle Hidden | Out-Null
    }

    Start-Sleep -Seconds 3
}

Write-Log 'Stopping HMS server.'
if ($nginxProc -and -not $nginxProc.HasExited) {
    & (Join-Path $Nginx 'nginx.exe') -p $Nginx -s quit 2>$null
    Start-Sleep -Seconds 2
}
Stop-Leftovers
Remove-Item $lock, (Join-Path $Data 'stop.flag') -ErrorAction SilentlyContinue
