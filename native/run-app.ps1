$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
# scheduled tasks/CI give a stub PATH; Office COM activation needs the real one
$env:PATH = [Environment]::GetEnvironmentVariable('PATH','Machine') + ';' + [Environment]::GetEnvironmentVariable('PATH','User')
$env:PD_TEMP = 'D:\pd-temp'
if (-not (Test-Path $env:PD_TEMP)) { New-Item -ItemType Directory -Path $env:PD_TEMP -Force | Out-Null }
$env:TEMP = $env:PD_TEMP
$env:TMP = $env:PD_TEMP
$electron = Join-Path $root 'node_modules\electron\dist\electron.exe'
if (-not (Test-Path -LiteralPath $electron)) { throw "electron not found: $electron" }
$ud = Join-Path $root '.userdata'
New-Item -ItemType Directory -Force -Path $ud | Out-Null
$tmp = 'D:\pd-temp'
New-Item -ItemType Directory -Force -Path $tmp | Out-Null

$extra = ''
$argsFile = Join-Path $PSScriptRoot 'run-args.txt'
if (Test-Path -LiteralPath $argsFile) { $extra = (Get-Content -LiteralPath $argsFile -Raw).Trim() }

$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = $electron
$psi.Arguments = '. --user-data-dir="' + $ud + '" --no-sandbox --enable-logging --remote-debugging-port=9222' + $(if ($extra) { ' ' + $extra } else { '' })
$psi.WorkingDirectory = $root
$psi.UseShellExecute = $false
try { $psi.EnvironmentVariables.Remove('ELECTRON_RUN_AS_NODE') | Out-Null } catch {}
$psi.EnvironmentVariables['TEMP'] = $tmp
$psi.EnvironmentVariables['TMP'] = $tmp
$p = [System.Diagnostics.Process]::Start($psi)
$p.Id | Out-File -Encoding ascii (Join-Path $root 'native\app.pid')
Write-Output ("started electron pid=" + $p.Id + " args=" + $psi.Arguments)
