@echo off
rem Removes the start-up task, firewall rule and desktop icon. The C:\HMS folder (with your data
rem and backups) is NOT deleted - delete it yourself after copying data\ somewhere safe.
net session >nul 2>&1
if %errorlevel% neq 0 (
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0uninstall.ps1"
echo HMS removed from start-up. Your data is still in %~dp0data
pause
