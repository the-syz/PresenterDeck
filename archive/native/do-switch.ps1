$ErrorActionPreference = 'Continue'
$root = Split-Path $PSScriptRoot -Parent
$ps1 = Join-Path $root 'native\switch-once.ps1'
$req = Join-Path $root 'native\req.json'
$out = Join-Path $root 'native\out.json'
Remove-Item -LiteralPath $out -ErrorAction SilentlyContinue
& powershell -NoProfile -ExecutionPolicy Bypass -File $ps1 $req $out
'ran switch-once'
