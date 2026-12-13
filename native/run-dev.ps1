$ErrorActionPreference = 'Continue'
$root = Split-Path $PSScriptRoot -Parent
$exe = Join-Path $root 'dist\win-unpacked\PresenterDeck.exe'
$wd = Split-Path $exe
$ude = Join-Path $root '.userdata'
$deck = Join-Path $root 'examples\product-launch'
$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = $exe
$psi.Arguments = '--user-data-dir="' + $ude + '" --no-sandbox --enable-logging "' + $deck + '"'
$psi.WorkingDirectory = $wd
$psi.UseShellExecute = $false
$psi.EnvironmentVariables['TEMP'] = 'D:\pd-temp'
$psi.EnvironmentVariables['TMP'] = 'D:\pd-temp'
$psi.EnvironmentVariables['PRESENTERDECK_DEV'] = '1'
$p = [System.Diagnostics.Process]::Start($psi)
'dev exe pid=' + $p.Id
