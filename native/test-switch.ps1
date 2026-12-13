$ErrorActionPreference = 'Continue'
$root = Split-Path $PSScriptRoot -Parent
$exe = Join-Path $root 'tools\switch-display.exe'
$log = Join-Path $root 'tools\desk-switch.log'
$run = {
  param($mode)
  $sw = [Diagnostics.Stopwatch]::StartNew()
  $out = & $exe $mode --json 2>&1
  $sw.Stop()
  $line = ('{0} | {1} ms | {2}' -f $mode, $sw.ElapsedMilliseconds, ($out -join ' '))
  Add-Content -LiteralPath $log -Value $line -Encoding UTF8
  $line
}
Set-Content -LiteralPath $log -Value ('=== ' + (Get-Date -Format 'HH:mm:ss') + ' pid=' + $PID) -Encoding UTF8
& $run 'status'
& $run 'extend'
Start-Sleep -Seconds 2
& $run 'status'
& $run 'clone'
Start-Sleep -Seconds 2
& $run 'status'
& $run 'extend'
Start-Sleep -Seconds 2
& $run 'status'
'--- done' | Add-Content -LiteralPath $log -Encoding UTF8
