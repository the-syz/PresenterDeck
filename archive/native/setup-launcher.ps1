$taskName = 'PDLauncher'
$ps = (Get-Command powershell.exe).Source
$runner = Join-Path $PSScriptRoot 'task-runner.ps1'
$tr = '"' + $ps + '" -NoProfile -ExecutionPolicy Bypass -File "' + $runner + '"'
$out = schtasks /create /tn $taskName /tr $tr /sc once /st 23:59 /it /f 2>&1
Write-Output ("create: " + ($out -join ' '))
