$ErrorActionPreference = 'SilentlyContinue'
Get-Process POWERPNT, WINWORD | Stop-Process -Force
Start-Sleep -Seconds 2

$job = Start-Job -ScriptBlock {
    try {
        $a = New-Object -ComObject PowerPoint.Application
        $v = $a.Version
        $n = $a.Presentations.Count
        $a.Quit()
        "ok version=$v presentations=$n"
    } catch {
        "fail " + $_.Exception.Message
    }
}
if (Wait-Job $job -Timeout 90) {
    Receive-Job $job
} else {
    "timeout after 90s"
    Stop-Job $job
    Get-Process POWERPNT | Select-Object Id, MainWindowTitle | Format-List
}
Remove-Job $job -Force
