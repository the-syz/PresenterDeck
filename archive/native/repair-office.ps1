$ErrorActionPreference = 'Continue'
Get-Process POWERPNT,EXCEL,WINWORD -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Seconds 3
foreach ($v in @('16.0','15.0')) {
  $base = "HKCU:\Software\Microsoft\Office\$v\PowerPoint\Resiliency"
  foreach ($sub in @('DisabledItems','StartupItems','DocumentRecovery')) {
    $p = Join-Path $base $sub
    if (Test-Path $p) { Remove-Item -LiteralPath $p -Recurse -Force; "removed $p" }
  }
}
$exe = 'C:\Program Files\Microsoft Office\Root\Office16\POWERPNT.EXE'
Start-Process $exe -ArgumentList '/regserver' -Wait
Start-Sleep -Seconds 5
'regserver done'
