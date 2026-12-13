@echo off
rem 开发用：只做 --dir 构建（约 20-30 秒），不生成 portable/zip 安装包
setlocal
cd /d "%~dp0.."
powershell -NoProfile -Command "Get-Process PresenterDeck,electron -ErrorAction SilentlyContinue | Stop-Process -Force" >nul 2>&1
set ELECTRON_BUILDER_CACHE=D:\eb-cache
call node_modules\.bin\electron-builder.cmd --dir --win --x64
if errorlevel 1 (
  echo [dev-build] 构建失败
  exit /b 1
)
echo [dev-build] 完成：dist\win-unpacked\PresenterDeck.exe
