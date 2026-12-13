param([string]$Script)
$ErrorActionPreference = 'Stop'
if (-not $Script) { $Script = Join-Path $PSScriptRoot 'agent-task.ps1' }
$name = 'PresenterdeckAgent'
$tr = 'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "' + $Script + '"'
& schtasks /create /tn $name /tr $tr /sc once /st 00:00 /it /f | Out-Null
if ($LASTEXITCODE -ne 0) {
  & schtasks /create /tn $name /tr $tr /sc once /st 00:00 /f | Out-Null
}
$q = & schtasks /query /tn $name 2>$null
if ($LASTEXITCODE -eq 0) { 'task ready'; exit 0 }
'task create failed'
exit 1
