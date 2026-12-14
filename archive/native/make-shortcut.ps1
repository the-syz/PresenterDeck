param([string]$Lnk, [string]$Target, [string]$Args, [string]$WorkDir)
$ErrorActionPreference = 'Stop'
$w = New-Object -ComObject WScript.Shell
$s = $w.CreateShortcut($Lnk)
$s.TargetPath = $Target
$s.Arguments = $Args
if ($WorkDir) { $s.WorkingDirectory = $WorkDir }
$s.WindowStyle = 7
$s.Save()
if (Test-Path -LiteralPath $Lnk) { 'shortcut ok' } else { 'shortcut missing'; exit 1 }
