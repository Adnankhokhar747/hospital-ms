@echo off
rem Starts the HMS server (normally it starts by itself when Windows starts).
rem the server runs as a Windows task (SYSTEM), so this needs administrator rights
net session >nul 2>&1
if %errorlevel% neq 0 (
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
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
