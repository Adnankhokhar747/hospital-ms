# Stops the HMS server: asks the watchdog to stop, waits, then makes sure nothing is left running.
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Data = Join-Path $Root 'data'
New-Item -ItemType Directory -Force -Path $Data | Out-Null
Set-Content (Join-Path $Data 'stop.flag') '1'

$pidFile = Join-Path $Data 'server.pid'
$watchdog = $null
if (Test-Path $pidFile) { $watchdog = Get-Process -Id ([int](Get-Content $pidFile)) -ErrorAction SilentlyContinue }
for ($i = 0; $i -lt 15 -and $watchdog -and -not $watchdog.HasExited; $i++) { Start-Sleep -Seconds 1 }
if ($watchdog -and -not $watchdog.HasExited) { Stop-Process -Id $watchdog.Id -Force -ErrorAction SilentlyContinue }
schtasks /End /TN 'HMS Server' 2>$null | Out-Null

Get-Process php-cgi, php, nginx -ErrorAction SilentlyContinue | Where-Object {
    try { $_.Path.StartsWith($Root, [StringComparison]::OrdinalIgnoreCase) } catch { $false }
} | Stop-Process -Force -ErrorAction SilentlyContinue
Remove-Item $pidFile, (Join-Path $Data 'stop.flag') -ErrorAction SilentlyContinue
Write-Host 'HMS server stopped.'
