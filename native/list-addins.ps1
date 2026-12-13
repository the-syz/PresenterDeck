$paths = @(
 'HKCU:\Software\Microsoft\Office\PowerPoint\AddIns',
 'HKCU:\Software\Microsoft\Office\PowerPoint\Add-ins',
 'HKLM:\Software\Microsoft\Office\PowerPoint\AddIns',
 'HKLM:\Software\WOW6432Node\Microsoft\Office\PowerPoint\AddIns'
)
foreach ($p in $paths) {
  if (!(Test-Path $p)) { continue }
  Write-Output "== $p"
  Get-ChildItem $p | ForEach-Object {
    $k = $_
    $lb = (Get-ItemProperty -Path $k.PSPath -ErrorAction SilentlyContinue).LoadBehavior
    Write-Output ("  " + $k.PSChildName + "  LoadBehavior=" + $lb)
  }
}
