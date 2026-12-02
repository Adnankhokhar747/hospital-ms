@echo off
rem Stops the HMS server (other computers cannot use the system until it is started again).
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0stop.ps1"
ping -n 3 127.0.0.1 >nul
