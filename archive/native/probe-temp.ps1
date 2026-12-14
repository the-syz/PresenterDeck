$out = Join-Path $PSScriptRoot 'probe-temp.log'
$lines = @()
foreach ($cand in @('D:\pd-temp', (Join-Path $env:USERPROFILE 'PresenterDeck\temp'), (Join-Path $env:LOCALAPPDATA 'Temp'), $env:TEMP)) {
  if (-not $cand) { continue }
  try {
    if (-not (Test-Path $cand)) { New-Item -ItemType Directory -Force -Path $cand | Out-Null }
    $f = Join-Path $cand ('probe-' + [guid]::NewGuid().ToString('N') + '.tmp')
    [IO.File]::WriteAllText($f, 'ok')
    Remove-Item -LiteralPath $f -Force
    $lines += ('OK   ' + $cand)
  } catch {
    $lines += ('FAIL ' + $cand + ' :: ' + $_.Exception.Message)
  }
}
$lines += ('user=' + $env:USERNAME + ' temp=' + $env:TEMP + ' il=' + ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator))
Set-Content -LiteralPath $out -Value $lines -Encoding UTF8
