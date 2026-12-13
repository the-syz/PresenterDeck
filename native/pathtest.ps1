Get-Process POWERPNT -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Seconds 2
$env:PATH = 'C:\WINDOWS\System32;C:\WINDOWS;C:\WINDOWS\System32\Wbem;C:\WINDOWS\System32\WindowsPowerShell\v1.0;'
try {
  $app = New-Object -ComObject PowerPoint.Application
  "minimal-PATH ok presCount=" + $app.Presentations.Count
  $app.Quit()
} catch { "minimal-PATH FAIL: " + $_.Exception.Message }
