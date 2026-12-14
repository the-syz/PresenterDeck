$res = @()
foreach ($p in @('D:\pd-temp','D:\pd-temp2','C:\WINDOWS\TEMP')) {
  try {
    if (-not (Test-Path $p)) { New-Item -ItemType Directory -Path $p -Force | Out-Null }
    $f = Join-Path $p ('probe-' + [guid]::NewGuid().ToString('N') + '.tmp')
    [IO.File]::WriteAllText($f, 'ok')
    Remove-Item -LiteralPath $f -Force
    $res += "$p OK"
  } catch { $res += "$p FAIL " + $_.Exception.Message }
}
$res -join "`n"
