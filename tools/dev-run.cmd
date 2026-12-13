@echo off
rem dev launcher: CreateProcess path, so SmartScreen reputation check is skipped
setlocal
"%~dp0..\..\presenterdeck\node_modules\.bin" >nul 2>&1
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0dev-run.ps1" %*
