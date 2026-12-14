Get-Process POWERPNT -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Seconds 2
Start-Process -FilePath 'C:\Program Files\Microsoft Office\Root\Office16\POWERPNT.EXE' -ArgumentList '/safemode'
Start-Sleep -Seconds 12
try {
  $app = [Runtime.InteropServices.Marshal]::GetActiveObject('PowerPoint.Application')
  "attach ok presCount=" + $app.Presentations.Count
  $p = $app.Presentations.Open('D:\pd-temp\sample.pptx', $true, $false, $false)
  "opened slides=" + $p.Slides.Count
  $w = $p.SlideShowSettings
  $w.ShowPresenterView = 0
  $sw = $w.Run()
  Start-Sleep -Seconds 2
  "show state=" + $sw.State + " pos=" + $sw.View.CurrentShowPosition
  $sw.View.Exit()
  $p.Close()
  $app.Quit()
  "done"
} catch { "FAIL: " + $_.Exception.Message }
