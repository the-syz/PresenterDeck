param([switch]$Cleanup)
$taskName = 'PDTest'
if ($Cleanup) {
    schtasks /delete /tn $taskName /f 2>&1 | Out-Null
    Write-Output "deleted"
    return
}

$root = Split-Path $PSScriptRoot -Parent
$ps = (Get-Command powershell.exe).Source
$script = Join-Path $PSScriptRoot 'run-hello.ps1'
$tr = '"' + $ps + '" -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + $script + '"'

$out = schtasks /create /tn $taskName /tr $tr /sc once /st 23:59 /it /f 2>&1
Write-Output ("create: " + ($out -join ' '))
$out2 = schtasks /run /tn $taskName 2>&1
Write-Output ("run: " + ($out2 -join ' '))
