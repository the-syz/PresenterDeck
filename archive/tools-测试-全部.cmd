@echo off
chcp 936 >nul
cd /d "%~dp0"
echo ===== 显示切换模块测试（扩展 <-> 复制）=====
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0switch.ps1" status
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0switch.ps1" extend
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0switch.ps1" clone
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0switch.ps1" extend
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0switch.ps1" status
echo.
echo 完事：现在应该是扩展模式（两块屏）。
pause
