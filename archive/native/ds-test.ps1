$ErrorActionPreference = 'Continue'
Add-Type -AssemblyName System.Windows.Forms
$out = Join-Path $PSScriptRoot 'ds-out.txt'
$lines = New-Object System.Collections.Generic.List[string]

function Snap($tag) {
  $s = [System.Windows.Forms.Screen]::AllScreens
  $lines.Add(("{0} screens={1} [{2}]" -f $tag, $s.Count, (($s | ForEach-Object { $_.DeviceName + ':' + $_.Bounds.Width + 'x' + $_.Bounds.Height }) -join ' ')))
}

Snap 'before'
$exe = 'C:\Windows\System32\DisplaySwitch.exe'
foreach ($flag in @('/extend', '/clone')) {
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $exe
  $psi.Arguments = $flag
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true
  $psi.ErrorDialog = $false
  $psi.WindowStyle = [System.Diagnostics.ProcessWindowStyle]::Hidden
  $p = [System.Diagnostics.Process]::Start($psi)
  $ok = $p.WaitForExit(5000)
  $lines.Add(("{0} started={1} exited={2} code={3}" -f $flag, $true, $ok, $(if ($ok) { $p.ExitCode } else { 'n/a' })))
  Start-Sleep -Milliseconds 2500
  Snap ('after ' + $flag)
}
# 最后切回扩展，别把用户留在复制模式
$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = $exe
$psi.Arguments = '/extend'
$psi.UseShellExecute = $false
$psi.CreateNoWindow = $true
$psi.ErrorDialog = $false
[void][System.Diagnostics.Process]::Start($psi)
Start-Sleep -Milliseconds 2500
Snap 'final'

Set-Content -LiteralPath $out -Value ($lines -join "`n") -Encoding utf8
Write-Output ($lines -join "`n")
