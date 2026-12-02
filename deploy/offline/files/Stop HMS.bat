@echo off
rem Stops the HMS server (other computers cannot use the system until it is started again).
rem the server runs as a Windows task (SYSTEM), so this needs administrator rights
net session >nul 2>&1
if %errorlevel% neq 0 (
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0stop.ps1"
ping -n 3 127.0.0.1 >nul
