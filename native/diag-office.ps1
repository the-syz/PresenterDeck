$ErrorActionPreference = 'SilentlyContinue'

"=== recent app errors ==="
Get-WinEvent -LogName Application -MaxEvents 120 |
  Where-Object { $_.ProviderName -match 'Application Error|Application Hang|Windows Error Reporting' } |
  Select-Object -First 8 |
  ForEach-Object { "[$($_.TimeCreated)] $($_.ProviderName)"; $_.Message.Substring(0, [Math]::Min(600, $_.Message.Length)); "---" }

"=== word COM test ==="
$job = Start-Job -ScriptBlock {
    try {
        $w = New-Object -ComObject Word.Application
        $v = $w.Version
        $w.Quit()
        "word_ok=$v"
    } catch {
        "word_fail=" + $_.Exception.Message
    }
}
if (Wait-Job $job -Timeout 45) { Receive-Job $job } else { "word_timeout"; Stop-Job $job }
Remove-Job $job -Force

"=== office click-to-run ==="
Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Office\ClickToRun\Configuration' |
  Select-Object VersionToReport, ProductReleaseIds, Platform, ClientCulture |
  Format-List

"=== ppt addins ==="
Get-ChildItem "$env:APPDATA\Microsoft\AddIns" -ErrorAction SilentlyContinue | Select-Object Name
Get-ItemProperty 'HKCU:\Software\Microsoft\Office\PowerPoint\AddIns\*' -ErrorAction SilentlyContinue |
  Select-Object PSChildName, LoadBehavior | Format-Table -AutoSize
