# HMS offline (LAN) installer / upgrader.
#   Run "Install HMS.bat" (asks for administrator rights).
#   Fresh install: copies everything to C:\HMS, creates the database, starts the server at boot,
#   opens the firewall port and opens the activation page.
#   Upgrade (C:\HMS already there): keeps data\ (database, license, backups), app\.env and app\storage,
#   replaces the program files and updates the database.
param(
    [string]$Target = 'C:\HMS',
    [int]$Port = 0,
    [switch]$NoService,  # test / portable use: no scheduled task, firewall rule or shortcut
    [switch]$Unattended  # run by HMS-Setup.exe: no questions, no pauses, no browser (the setup wizard does that)
)

$ErrorActionPreference = 'Stop'
$Src = Split-Path -Parent $MyInvocation.MyCommand.Path
$TaskName = 'HMS Server'

function Say($msg, $color = 'Gray') { Write-Host $msg -ForegroundColor $color }
function Fail($msg) {
    Say "ERROR: $msg" Red
    if ($Unattended) { try { Set-Content (Join-Path $env:TEMP 'hms-install-error.txt') $msg } catch { } }
    elseif (-not $NoService) { Read-Host 'Press Enter to close' }
    exit 1
}

if (-not $NoService) {
    $admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
    if (-not $admin) { Fail 'Run "Install HMS.bat" (it asks for administrator rights).' }
}
Remove-Item (Join-Path $env:TEMP 'hms-install-error.txt') -ErrorAction SilentlyContinue
foreach ($need in 'app', 'php', 'nginx', 'templates', 'HMS-Server.ps1') {
    if (-not (Test-Path (Join-Path $Src $need))) { Fail "Package is incomplete: '$need' missing. Extract the whole zip first." }
}

$Target = [IO.Path]::GetFullPath($Target)
$Data = Join-Path $Target 'data'
$App = Join-Path $Target 'app'
$PhpDir = Join-Path $Target 'php'
$upgrade = Test-Path (Join-Path $App 'artisan')
Say ''
Say ('HMS offline installer  ->  ' + $Target + $(if ($upgrade) { '  (upgrade)' } else { '' })) Cyan

# ---- stop a running server
if ($upgrade) {
    Say 'Stopping the running server...'
    New-Item -ItemType Directory -Force -Path $Data | Out-Null
    Set-Content (Join-Path $Data 'stop.flag') '1'
    if (-not $NoService) { schtasks /End /TN $TaskName 2>$null | Out-Null }
    Start-Sleep -Seconds 5
    Get-Process php-cgi, php, nginx -ErrorAction SilentlyContinue | Where-Object {
        try { $_.Path.StartsWith($Target, [StringComparison]::OrdinalIgnoreCase) } catch { $false }
    } | Stop-Process -Force -ErrorAction SilentlyContinue
    Remove-Item (Join-Path $Data 'server.pid'), (Join-Path $Data 'stop.flag') -ErrorAction SilentlyContinue
}

# ---- copy program files
Say 'Copying files...'
New-Item -ItemType Directory -Force -Path $Target, $Data, (Join-Path $Data 'logs'), (Join-Path $Data 'backups'), (Join-Path $Data 'tmp') | Out-Null
$keepEnv = $null
if ($upgrade) {
    $keepEnv = Get-Content (Join-Path $App '.env') -Raw -ErrorAction SilentlyContinue
    # replace code, keep storage (uploaded files, logs)
    Get-ChildItem $App -Force | Where-Object { $_.Name -notin @('storage', '.env') } | Remove-Item -Recurse -Force
    Remove-Item $PhpDir, (Join-Path $Target 'nginx') -Recurse -Force -ErrorAction SilentlyContinue
}
robocopy (Join-Path $Src 'app') $App /E /NFL /NDL /NJH /NJS /NP /XD (Join-Path $Src 'app\storage') | Out-Null
if (-not (Test-Path (Join-Path $App 'storage'))) {
    robocopy (Join-Path $Src 'app\storage') (Join-Path $App 'storage') /E /NFL /NDL /NJH /NJS /NP | Out-Null
}
robocopy (Join-Path $Src 'php') $PhpDir /E /NFL /NDL /NJH /NJS /NP | Out-Null
robocopy (Join-Path $Src 'nginx') (Join-Path $Target 'nginx') /E /NFL /NDL /NJH /NJS /NP | Out-Null
robocopy (Join-Path $Src 'templates') (Join-Path $Target 'templates') /E /NFL /NDL /NJH /NJS /NP | Out-Null
foreach ($f in Get-ChildItem $Src -File) {
    if ($f.Extension -in '.ps1', '.bat', '.txt', '.md', '.ico' -and $f.Name -ne 'Install HMS.bat') { Copy-Item $f.FullName $Target -Force }
}
foreach ($d in 'framework\cache\data', 'framework\sessions', 'framework\views', 'logs', 'app\public', 'app\private') {
    New-Item -ItemType Directory -Force -Path (Join-Path $App "storage\$d") | Out-Null
}

# ---- port
if ($Port -eq 0) {
    if ($upgrade -and (Test-Path (Join-Path $Data 'port.txt'))) { $Port = [int](Get-Content (Join-Path $Data 'port.txt')) }
    else {
        $Port = 80
        $busy = Get-NetTCPConnection -State Listen -LocalPort 80 -ErrorAction SilentlyContinue
        if ($busy) { $Port = 8080; Say 'Port 80 is used by another program; using 8080.' Yellow }
    }
}
Set-Content (Join-Path $Data 'port.txt') $Port

# ---- config files from templates
function Fill($text) {
    return $text.Replace('__DATA__', $Data).Replace('__PHP__', $PhpDir).Replace('__APP__', $App).Replace('__PORT__', [string]$Port)
}
$utf8 = New-Object System.Text.UTF8Encoding($false)
[IO.File]::WriteAllText((Join-Path $PhpDir 'php.ini'), (Fill (Get-Content (Join-Path $Target 'templates\php.ini') -Raw)), $utf8)
$ngx = (Get-Content (Join-Path $Target 'templates\nginx.conf') -Raw)
$ngx = $ngx.Replace('__DATA__', $Data.Replace('\', '/')).Replace('__APP__', $App.Replace('\', '/')).Replace('__PORT__', [string]$Port)
[IO.File]::WriteAllText((Join-Path $Target 'nginx\conf\nginx.conf'), $ngx, $utf8)

$envFile = Join-Path $App '.env'
if ($keepEnv) { [IO.File]::WriteAllText($envFile, $keepEnv, $utf8) }
$freshEnv = -not (Test-Path $envFile)
if ($freshEnv) { [IO.File]::WriteAllText($envFile, (Fill (Get-Content (Join-Path $Target 'templates\env') -Raw)), $utf8) }

# ---- database
$php = Join-Path $PhpDir 'php.exe'
$ini = Join-Path $PhpDir 'php.ini'
function Artisan { param([Parameter(ValueFromRemainingArguments = $true)]$a)
    & $php -c $ini (Join-Path $App 'artisan') @a
    if ($LASTEXITCODE -ne 0) { Fail ('php artisan ' + ($a -join ' ') + ' failed.') }
}
& $php -c $ini -v | Out-Null
if ($LASTEXITCODE -ne 0) { Fail 'PHP does not start on this computer (Visual C++ runtime missing?). Install "VC_redist.x64.exe" from Microsoft and run again.' }

Push-Location $App
try {
    if ($freshEnv) { Artisan key:generate --force --no-interaction }
    $db = Join-Path $Data 'hms.sqlite'
    if (-not (Test-Path $db)) { New-Item -ItemType File -Path $db | Out-Null }
    elseif ($upgrade) {
        Copy-Item $db (Join-Path $Data ('backups\hms-before-upgrade-' + (Get-Date -Format 'yyyy-MM-dd_HHmmss') + '.sqlite'))
    }
    Say 'Preparing the database...'
    Artisan migrate --force --no-interaction
    Artisan optimize:clear
    Artisan optimize
} finally { Pop-Location }

# ---- shortcuts: open HMS in its own app window (Edge / Chrome "--app" mode: no address bar or tabs)
function Find-Browser {
    foreach ($exe in 'msedge.exe', 'chrome.exe') {
        foreach ($root in 'HKLM:', 'HKCU:') {
            $p = (Get-ItemProperty "$root\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\$exe" -ErrorAction SilentlyContinue).'(default)'
            if ($p) { $p = $p.Trim('"') }
            if ($p -and (Test-Path $p)) { return $p }
        }
    }
    foreach ($p in "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
                   "$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe") {
        if (Test-Path $p) { return $p }
    }
    return $null
}
function New-HmsShortcut([string]$Path, [string]$Url) {
    $dir = Split-Path -Parent $Path
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    Remove-Item ($Path -replace '\.lnk$', '.url') -ErrorAction SilentlyContinue   # older versions made a .url
    $browser = Find-Browser
    if (-not $browser) {   # no Edge / Chrome: plain web link opens the default browser
        Set-Content -Path ($Path -replace '\.lnk$', '.url') -Value "[InternetShortcut]`r`nURL=$Url`r`nIconFile=$Target\hms.ico`r`nIconIndex=0`r`n"
        return
    }
    $lnk = (New-Object -ComObject WScript.Shell).CreateShortcut($Path)
    $lnk.TargetPath = $browser
    $lnk.Arguments = "--app=$Url --start-maximized"
    $lnk.WorkingDirectory = Split-Path -Parent $browser
    $lnk.IconLocation = "$Target\hms.ico,0"
    $lnk.Description = 'Hospital Management System'
    $lnk.Save()
}

# ---- start at boot, firewall, shortcut
$url = "http://localhost$(if ($Port -ne 80) { ':' + $Port })"
# app-window shortcut inside the install folder (used by the setup's "Open now" and as a spare)
New-HmsShortcut (Join-Path $Target 'Hospital Management.lnk') "$url/"
if (-not $NoService) {
    Say 'Registering the server to start with Windows...'
    $cmd = 'powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + (Join-Path $Target 'HMS-Server.ps1') + '"'
    schtasks /Create /TN $TaskName /TR $cmd /SC ONSTART /RU SYSTEM /RL HIGHEST /F | Out-Null
    netsh advfirewall firewall delete rule name="$TaskName" 2>$null | Out-Null
    netsh advfirewall firewall add rule name="$TaskName" dir=in action=allow protocol=TCP localport=$Port profile=any | Out-Null
    New-HmsShortcut (Join-Path ([Environment]::GetFolderPath('CommonDesktopDirectory')) 'Hospital Management.lnk') "$url/"
    New-HmsShortcut (Join-Path ([Environment]::GetFolderPath('CommonPrograms')) 'Hospital Management\Hospital Management.lnk') "$url/"
    schtasks /Run /TN $TaskName | Out-Null
} else {
    Start-Process powershell.exe -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', ('"' + (Join-Path $Target 'HMS-Server.ps1') + '"')) -WindowStyle Hidden
}

Say 'Waiting for the server...'
$ok = $false
for ($i = 0; $i -lt 30 -and -not $ok; $i++) {
    Start-Sleep -Seconds 1
    try { $r = Invoke-WebRequest "$url/api/license/status" -UseBasicParsing -TimeoutSec 3; $ok = $r.StatusCode -eq 200 } catch { }
}
if (-not $ok) { Fail "Server did not answer at $url . See $Data\logs" }

$ips = @(Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } | ForEach-Object { $_.IPAddress })
Say ''
Say 'HMS is running.' Green
Say "  On this computer:   $url"
foreach ($ip in $ips) { Say ("  Other computers:    http://$ip" + $(if ($Port -ne 80) { ':' + $Port } else { '' })) }
Say '  (Give this server PC a fixed IP in the router so the address does not change.)'
$others = @($ips | ForEach-Object { "http://$_" + $(if ($Port -ne 80) { ':' + $Port } else { '' }) })
Set-Content (Join-Path $Data 'server-address.txt') (@("This computer: $url") + @($others | ForEach-Object { "Other computers: $_" }))
Say "  Data and backups:   $Data"
Say ''
if (-not $NoService -and -not $Unattended) {
    Start-Process "$url/$(if ($upgrade) { 'login' } else { 'activate' })"
    Read-Host 'Press Enter to close'
}
