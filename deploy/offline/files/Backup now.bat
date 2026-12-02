@echo off
rem Makes a backup of the database now (automatic backups also run every 12 hours).
rem Optional: drag a folder / USB drive onto this file to copy the backup there too.
cd /d "%~dp0app"
if "%~1"=="" (
  "%~dp0php\php.exe" -c "%~dp0php\php.ini" artisan hms:backup --keep=30
) else (
  "%~dp0php\php.exe" -c "%~dp0php\php.ini" artisan hms:backup --keep=30 --copy-to="%~1"
)
echo.
echo Backups are in %~dp0data\backups
pause
