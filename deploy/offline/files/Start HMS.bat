@echo off
rem Starts the HMS server (normally it starts by itself when Windows starts).
cd /d "%~dp0"
schtasks /Query /TN "HMS Server" >nul 2>&1
if %errorlevel% equ 0 (
  schtasks /Run /TN "HMS Server" >nul 2>&1
  if not errorlevel 1 goto started
)
start "" /min powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%~dp0HMS-Server.ps1"
:started
echo HMS server started. Open the "Hospital Management" icon on the desktop.
ping -n 4 127.0.0.1 >nul
