$ErrorActionPreference = 'Continue'
$root = Split-Path $PSScriptRoot -Parent
$cmd = Join-Path $root 'tools\dev-run.cmd'
$deck = Join-Path $root 'examples\product-launch'
& cmd.exe /c "`"$cmd`" `"$deck`""
Start-Sleep -Seconds 2
Get-Process PresenterDeck -ErrorAction SilentlyContinue | Select-Object Id, MainWindowTitle | Format-Table -Auto
