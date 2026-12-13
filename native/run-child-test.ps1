$root = Split-Path $PSScriptRoot -Parent
$electron = Join-Path $root 'node_modules\electron\dist\electron.exe'
$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = $electron
$psi.Arguments = 'spike/child-test.js --no-sandbox'
$psi.WorkingDirectory = $root
$psi.UseShellExecute = $false
try { $psi.EnvironmentVariables.Remove('ELECTRON_RUN_AS_NODE') | Out-Null } catch {}
$psi.EnvironmentVariables['TEMP'] = 'D:\pd-temp'
$psi.EnvironmentVariables['TMP'] = 'D:\pd-temp'
$p = [System.Diagnostics.Process]::Start($psi)
$p.WaitForExit(60000) | Out-Null
'child-test done'
