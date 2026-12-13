@echo off
rem PresenterDeck launcher: kills stale instances (with confirmation), starts the app
rem without ShellExecute, so SmartScreen / Smart App Control does not block it.
setlocal
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-presenterdeck.ps1" %*
