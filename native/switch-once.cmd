@echo off
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0switch-once.ps1" %*
