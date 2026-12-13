@echo off
chcp 936 >nul
cd /d "%~dp0"
echo 正在切换到复制...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0switch.ps1" clone
echo.
pause
