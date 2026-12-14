$root = Split-Path $PSScriptRoot -Parent
$ppt = 'C:\Program Files\Microsoft Office\Root\Office16\POWERPNT.EXE'
$file = Join-Path $root 'examples\selftest\sample.pptx'
if (Test-Path $ppt) {
  Start-Process -FilePath $ppt -ArgumentList ('"' + $file + '"')
  Set-Content -LiteralPath (Join-Path $PSScriptRoot 'ppt-gui.log') -Value ('started ' + $file) -Encoding UTF8
} else {
  Set-Content -LiteralPath (Join-Path $PSScriptRoot 'ppt-gui.log') -Value ('missing ' + $ppt) -Encoding UTF8
}
