$ErrorActionPreference = 'Continue'
$exe = 'C:\Program Files\Microsoft Office\Root\Office16\POWERPNT.EXE'
$file = 'D:\pd-temp\sample.pptx'
$tmp = 'D:\pd-temp'
$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = $exe
$psi.Arguments = '"' + $file + '"'
$psi.UseShellExecute = $false
$psi.WorkingDirectory = (Split-Path -Parent $exe)
$psi.EnvironmentVariables['TEMP'] = $tmp
$psi.EnvironmentVariables['TMP'] = $tmp
[System.Diagnostics.Process]::Start($psi) | Out-Null
