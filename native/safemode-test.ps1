Get-Process POWERPNT -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Seconds 2
$exe = 'C:\Program Files\Microsoft Office\Root\Office16\POWERPNT.EXE'
Start-Process -FilePath $exe -ArgumentList '/safemode'
Start-Sleep -Seconds 12
try {
  $app = [Runtime.InteropServices.Marshal]::GetActiveObject('PowerPoint.Application')
  "attach ok"
  "presCount=" + $app.Presentations.Count
  $p = $app.Presentations.Open('E:\HuaweiMoveData\Users\沈\Documents\deepseek-harness\default-workspace\presenterdeck\test\sample.pptx', $true, $false, $false)
  "opened slides=" + $p.Slides.Count
  $p.Close()
  $app.Quit()
  "done"
} catch {
  "FAIL: " + $_.Exception.Message
}
