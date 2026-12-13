@echo off
rem remove Mark-of-the-Web from dist files so SmartScreen stops blocking them
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0unblock.ps1"
pause
