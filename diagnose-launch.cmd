@echo off
setlocal
echo PresenterDeck launch diagnosis (log: %LOCALAPPDATA%\PresenterDeck\launch.log)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0diagnose-launch.ps1"
pause
