# Removes HMS from Windows start-up: stops the server, deletes the scheduled task, firewall rule and
# desktop icon. Program files / data are removed by the uninstaller (HMS-Setup) or by you.
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
& (Join-Path $Root 'stop.ps1')
schtasks /Delete /TN 'HMS Server' /F 2>$null | Out-Null
netsh advfirewall firewall delete rule name="HMS Server" 2>$null | Out-Null
$desk = [Environment]::GetFolderPath('CommonDesktopDirectory')
$menu = Join-Path ([Environment]::GetFolderPath('CommonPrograms')) 'Hospital Management'
Remove-Item (Join-Path $desk 'Hospital Management.lnk'), (Join-Path $desk 'Hospital Management.url'),
    (Join-Path $menu 'Hospital Management.lnk'), (Join-Path $menu 'Hospital Management.url') -ErrorAction SilentlyContinue
Write-Host 'HMS removed from start-up.'
