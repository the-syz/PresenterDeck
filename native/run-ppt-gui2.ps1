$ErrorActionPreference = 'Continue'
$root = Split-Path $PSScriptRoot -Parent
$exe = 'C:\Program Files\Microsoft Office\Root\Office16\POWERPNT.EXE'
$file = Join-Path $root 'examples\selftest\sample.pptx'
$tmp = 'D:\pd-temp'
if (-not (Test-Path -LiteralPath $tmp)) { New-Item -ItemType Directory -Path $tmp -Force | Out-Null }
$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = $exe
$psi.Arguments = '"' + $file + '"'
$psi.UseShellExecute = $false
$psi.WorkingDirectory = (Split-Path -Parent $exe)
$psi.EnvironmentVariables['TEMP'] = $tmp
$psi.EnvironmentVariables['TMP'] = $tmp
[System.Diagnostics.Process]::Start($psi) | Out-Null
Set-Content -LiteralPath (Join-Path $PSScriptRoot 'ppt-gui2.log') -Value ('started ' + $file + ' temp=' + $tmp) -Encoding UTF8
