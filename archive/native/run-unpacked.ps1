$ErrorActionPreference = 'Continue'
$root = Split-Path $PSScriptRoot -Parent
$exe = Join-Path $root 'dist\win-unpacked\PresenterDeck.exe'
$ude = Join-Path $root '.userdata'
$deck = Join-Path $root 'examples\product-launch'
$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = $exe
$psi.Arguments = '--user-data-dir="' + $ude + '" --no-sandbox --remote-debugging-port=9222 --enable-logging "' + $deck + '"'
$psi.WorkingDirectory = (Split-Path $exe)
$psi.UseShellExecute = $false
$psi.EnvironmentVariables['TEMP'] = 'D:\pd-temp'
$psi.EnvironmentVariables['TMP'] = 'D:\pd-temp'
$psi.EnvironmentVariables['PRESENTERDECK_DEV'] = '1'
$p = [System.Diagnostics.Process]::Start($psi)
'unpacked pid=' + $p.Id
