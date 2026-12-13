$root = Split-Path $PSScriptRoot -Parent
$exe = Join-Path $root 'dist\win-unpacked\PresenterDeck.exe'
$prof = Join-Path $root 'test\ro-profile'
$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = $exe
$psi.Arguments = "--no-sandbox --enable-logging --remote-debugging-port=9222 --user-data-dir=`"$prof`""
$psi.WorkingDirectory = Split-Path $exe
$psi.UseShellExecute = $false
$p = [System.Diagnostics.Process]::Start($psi)
Start-Sleep -Seconds 8
'pid=' + $p.Id + ' exited=' + $p.HasExited
