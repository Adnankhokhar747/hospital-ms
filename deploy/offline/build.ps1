# Builds the offline (LAN) package on the developer PC:
#   dist-offline\HMS-Offline\  (ready folder),  dist-offline\HMS-Offline-<date>.zip
#   and dist-offline\HMS-Setup-<version>.exe (Windows installer; needs Inno Setup 6:
#   winget install JRSoftware.InnoSetup)
# Needs: node/npm, PHP 8.4 (NTS x64) in PATH, composer, internet once (nginx download, cached).
#   powershell -ExecutionPolicy Bypass -File deploy\offline\build.ps1 [-Version 1.1.0] [-NoZip] [-NoExe]
param(
    [string]$NginxVersion = '1.26.3',
    [string]$Version = '1.1.0',
    [switch]$NoZip,
    [switch]$NoExe,
    [switch]$SkipFrontend
)

$ErrorActionPreference = 'Stop'
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
$Repo = (Resolve-Path (Join-Path $Here '..\..')).Path
$Backend = Join-Path $Repo 'backend'
$Frontend = Join-Path $Repo 'frontend'
$Out = Join-Path $Repo 'dist-offline'
$Pkg = Join-Path $Out 'HMS-Offline'
$Cache = Join-Path $Here 'cache'

function Step($m) { Write-Host "==> $m" -ForegroundColor Cyan }
function RoboCopy-Dir($from, $to, [string[]]$exDirs = @(), [string[]]$exFiles = @()) {
    $a = @($from, $to, '/E', '/NFL', '/NDL', '/NJH', '/NJS', '/NP')
    if ($exDirs.Count) { $a += '/XD'; $a += $exDirs }
    if ($exFiles.Count) { $a += '/XF'; $a += $exFiles }
    & robocopy @a | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "robocopy failed: $from -> $to" }
}

if (-not (Test-Path (Join-Path $Backend 'resources\license\public.pem'))) {
    throw 'resources\license\public.pem missing. Run: php artisan hms:license-keys (once, on the provider side).'
}

# ---- 1. React app
if (-not $SkipFrontend) {
    Step 'Building the React app'
    Push-Location $Frontend
    & npm run build
    if ($LASTEXITCODE -ne 0) { throw 'npm run build failed' }
    Pop-Location
}

# ---- 2. clean staging
Step "Staging in $Pkg"
if (Test-Path $Pkg) { Remove-Item $Pkg -Recurse -Force }
New-Item -ItemType Directory -Force -Path $Pkg, $Cache | Out-Null

# ---- 3. Laravel app (never the private key, .env, database or dev files)
Step 'Copying the Laravel app'
$app = Join-Path $Pkg 'app'
RoboCopy-Dir $Backend $app @(
    (Join-Path $Backend 'vendor'), (Join-Path $Backend 'node_modules'), (Join-Path $Backend 'tests'),
    (Join-Path $Backend 'storage'), (Join-Path $Backend '.git'), (Join-Path $Backend 'public\build')
) @('.env', '.env.backup', '.env.production', '*.sqlite', '*.sqlite-*', '.phpunit.result.cache', 'phpunit.xml', '*.log')
Get-ChildItem (Join-Path $app 'bootstrap\cache') -Filter '*.php' -ErrorAction SilentlyContinue | Remove-Item -Force
foreach ($d in 'framework\cache\data', 'framework\sessions', 'framework\views', 'logs', 'app\public', 'app\private') {
    New-Item -ItemType Directory -Force -Path (Join-Path $app "storage\$d") | Out-Null
}
if (Get-ChildItem $app -Recurse -Filter 'private.pem' -ErrorAction SilentlyContinue) { throw 'Private key found in the package - aborting.' }

Step 'Installing PHP packages (no dev)'
Push-Location $app
$composer = (Get-Command composer -ErrorAction SilentlyContinue).Source
if (-not $composer) { throw 'composer not found in PATH' }
& $composer install --no-dev --optimize-autoloader --no-interaction --no-progress --quiet
if ($LASTEXITCODE -ne 0) { throw 'composer install failed' }
Pop-Location

Step 'Adding the React build to public\'
RoboCopy-Dir (Join-Path $Frontend 'dist') (Join-Path $app 'public')

# ---- 4. PHP runtime
Step 'Copying PHP'
$phpSrc = Split-Path -Parent (Get-Command php).Source
$phpDst = Join-Path $Pkg 'php'
RoboCopy-Dir $phpSrc $phpDst @((Join-Path $phpSrc 'dev'), (Join-Path $phpSrc 'extras'), (Join-Path $phpSrc 'lib')) @('*.db', 'php.ini', 'php.ini-*', 'deplister.exe', 'phpdbg.exe', '*.pdb')
foreach ($need in 'php.exe', 'php-cgi.exe', 'ext\php_pdo_sqlite.dll', 'ext\php_opcache.dll') {
    if (-not (Test-Path (Join-Path $phpDst $need))) { throw "PHP is missing $need" }
}
# Visual C++ runtime next to php.exe, so PCs without "VC++ Redistributable" still work
foreach ($dll in 'vcruntime140.dll', 'vcruntime140_1.dll', 'msvcp140.dll') {
    $s = Join-Path $env:WINDIR "System32\$dll"
    if (Test-Path $s) { Copy-Item $s $phpDst -Force }
}

# ---- 5. nginx
Step "nginx $NginxVersion"
$zip = Join-Path $Cache "nginx-$NginxVersion.zip"
if (-not (Test-Path $zip)) {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    Invoke-WebRequest "https://nginx.org/download/nginx-$NginxVersion.zip" -OutFile $zip -UseBasicParsing
}
$tmp = Join-Path $Cache "nginx-$NginxVersion"
if (-not (Test-Path $tmp)) { Expand-Archive $zip -DestinationPath $Cache -Force }
RoboCopy-Dir $tmp (Join-Path $Pkg 'nginx') @((Join-Path $tmp 'html'), (Join-Path $tmp 'contrib'), (Join-Path $tmp 'docs'))
New-Item -ItemType Directory -Force -Path (Join-Path $Pkg 'nginx\logs'), (Join-Path $Pkg 'nginx\temp') | Out-Null

# ---- 6. installer scripts (batch files need CRLF line endings)
Step 'Installer scripts'
RoboCopy-Dir (Join-Path $Here 'files') $Pkg
Get-ChildItem $Pkg -File | Where-Object { $_.Extension -in '.bat', '.ps1', '.txt' } | ForEach-Object {
    $t = [IO.File]::ReadAllText($_.FullName) -replace "`r?`n", "`r`n"
    [IO.File]::WriteAllText($_.FullName, $t, (New-Object System.Text.UTF8Encoding($false)))
}
$rev = (& git -C $Repo rev-parse --short HEAD 2>$null)
Set-Content (Join-Path $Pkg 'VERSION.txt') ("HMS offline $Version  built " + (Get-Date -Format 'yyyy-MM-dd HH:mm') + "  commit $rev")

$size = (Get-ChildItem $Pkg -Recurse -File | Measure-Object Length -Sum).Sum / 1MB
Write-Host ("Package folder: {0} ({1:N0} MB)" -f $Pkg, $size) -ForegroundColor Green

# ---- 7. zip
if (-not $NoZip) {
    Step 'Zipping'
    $z = Join-Path $Out ("HMS-Offline-" + (Get-Date -Format 'yyyy-MM-dd') + '.zip')
    if (Test-Path $z) { Remove-Item $z -Force }
    Compress-Archive -Path (Join-Path $Pkg '*') -DestinationPath $z -CompressionLevel Optimal
    Write-Host ("Zip: {0} ({1:N0} MB)" -f $z, ((Get-Item $z).Length / 1MB)) -ForegroundColor Green
}

# ---- 8. Setup.exe (Inno Setup)
if (-not $NoExe) {
    $iscc = @(
        (Get-Command iscc -ErrorAction SilentlyContinue).Source,
        "$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe",
        "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe",
        "$env:ProgramFiles\Inno Setup 6\ISCC.exe"
    ) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
    if (-not $iscc) {
        Write-Host 'Inno Setup not found - Setup.exe skipped (winget install JRSoftware.InnoSetup).' -ForegroundColor Yellow
    } else {
        Step "Building HMS-Setup-$Version.exe"
        & $iscc /Q "/DSourceDir=$Pkg" "/DOutputDir=$Out" "/DAppVersion=$Version" (Join-Path $Here 'installer\hms.iss')
        if ($LASTEXITCODE -ne 0) { throw 'Inno Setup failed' }
        $exe = Join-Path $Out "HMS-Setup-$Version.exe"
        Write-Host ("Setup: {0} ({1:N0} MB)" -f $exe, ((Get-Item $exe).Length / 1MB)) -ForegroundColor Green
    }
}
