$ErrorActionPreference = 'Continue'
$root = Split-Path $PSScriptRoot -Parent
$exe = Join-Path $root 'dist\win-unpacked\PresenterDeck.exe'
$out = Join-Path $env:TEMP 'pd-devstart.txt'
$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = $exe
$psi.WorkingDirectory = Split-Path $exe
$psi.UseShellExecute = $false
$psi.RedirectStandardOutput = $true
$psi.RedirectStandardError = $true
$psi.CreateNoWindow = $true
$psi.EnvironmentVariables['ELECTRON_ENABLE_LOGGING'] = '1'
$p = [System.Diagnostics.Process]::Start($psi)
$exited = $p.WaitForExit(12000)
$txt = ''
if ($exited) {
  $txt += 'exited code=' + $p.ExitCode + "`n"
  try { $txt += $p.StandardError.ReadToEnd() } catch { }
  try { $txt += $p.StandardOutput.ReadToEnd() } catch { }
} else {
  $txt += 'still running pid=' + $p.Id + "`n"
  try { $txt += $p.StandardError.ReadToEnd() } catch { }
}
Set-Content -LiteralPath $out -Value $txt -Encoding UTF8
'written ' + $out
