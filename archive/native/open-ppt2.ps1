$ErrorActionPreference='Stop'
$path='E:\HuaweiMoveData\Users\沈\Documents\deepseek-harness\default-workspace\presenterdeck\test\sample.pptx'
$app = New-Object -ComObject PowerPoint.Application
$app.Visible = -1
$pres = $app.Presentations.Open($path, $true, $false, $false)
Start-Sleep -Seconds 2
"opened slides=$($pres.Slides.Count) name=$($pres.Name)"
