@echo off
setlocal
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0make-shortcut.ps1" %*
