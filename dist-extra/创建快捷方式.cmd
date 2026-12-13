@echo off
setlocal
echo Creating PresenterDeck launcher shortcut...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0make-launcher-shortcut.ps1"
