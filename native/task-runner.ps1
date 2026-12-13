$root = Split-Path $PSScriptRoot -Parent
$cfgPath = Join-Path $PSScriptRoot 'launch.json'
$cfg = Get-Content -LiteralPath $cfgPath -Raw -Encoding UTF8 | ConvertFrom-Json
$out = Join-Path $PSScriptRoot 'last-run.log'
$ps = (Get-Command powershell.exe).Source
$argList = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $cfg.script)
foreach ($a in $cfg.args) { $argList += $a }
Set-Location $root
& $ps @argList *> $out
"exit=$LASTEXITCODE" | Add-Content $out
