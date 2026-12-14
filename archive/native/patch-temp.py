p = r'E:\HuaweiMoveData\Users\沈\Documents\deepseek-harness\default-workspace\presenterdeck\native\agent.ps1'
s = open(p, encoding='utf-8').read()
start = s.index('# Add-Type compiles through TEMP')
end = s.index('[Console]::InputEncoding')
new = r'''# Add-Type compiles through TEMP; when launched from a SYSTEM-ish context TEMP
# may point at a read-only location. Pick the first directory that really accepts
# a file write.
$projTemp = Join-Path (Split-Path $PSScriptRoot -Parent) '.userdata\temp\agent'
$candidates = @()
if ($env:TEMP) { $candidates += (Join-Path $env:TEMP 'presenterdeck-agent') }
$candidates += $projTemp
foreach ($cand in $candidates) {
  try {
    New-Item -ItemType Directory -Force -Path $cand | Out-Null
    $probe = Join-Path $cand ('probe-' + [guid]::NewGuid().ToString('N') + '.tmp')
    [System.IO.File]::WriteAllText($probe, 'ok')
    Remove-Item -LiteralPath $probe -Force
    $env:TEMP = $cand
    $env:TMP = $cand
    break
  } catch {}
}

'''
s = s[:start] + new + s[end:]
open(p, 'w', encoding='utf-8').write(s)
print('ok')
