param([string]$Target = '')
$root = Split-Path $PSScriptRoot -Parent
$exe = Join-Path $root 'dist\win-unpacked\PresenterDeck.exe'
if (-not (Test-Path -LiteralPath $exe)) {
  Write-Host '[dev-run] dist\win-unpacked not found, run tools\dev-build.cmd first'
  exit 1
}
$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = $exe
$psi.WorkingDirectory = Split-Path $exe
$psi.UseShellExecute = $false
$args = '--no-sandbox'
if ($Target -ne '') { $args = $args + ' "' + $Target + '"' }
$psi.Arguments = $args
$p = [System.Diagnostics.Process]::Start($psi)
Write-Host ('[dev-run] started pid=' + $p.Id)
