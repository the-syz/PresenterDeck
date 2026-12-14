$ErrorActionPreference = 'Continue'
$root = Split-Path $PSScriptRoot -Parent
$exe = Join-Path $root 'dist\win-unpacked\PresenterDeck.exe'
$out = Join-Path $root 'native\unpacked-out.log'
$err = Join-Path $root 'native\unpacked-err.log'
Remove-Item $out, $err -ErrorAction SilentlyContinue
$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = $exe
$psi.Arguments = '--no-sandbox --enable-logging --remote-debugging-port=9222 --user-data-dir="' + (Join-Path $root '.userdata-pkg') + '"'
$psi.WorkingDirectory = Split-Path $exe
$psi.UseShellExecute = $false
$p = [System.Diagnostics.Process]::Start($psi)
Start-Sleep -Seconds 6
'pid=' + $p.Id + ' exited=' + $p.HasExited
if ($p.HasExited) { 'exitcode=' + $p.ExitCode }
