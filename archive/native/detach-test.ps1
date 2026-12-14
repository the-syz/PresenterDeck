$ErrorActionPreference = 'Continue'
$root = Split-Path $PSScriptRoot -Parent
$exe = Join-Path $root 'dist\win-unpacked\PresenterDeck.exe'
$ude = Join-Path $root '.userdata'
$deck = Join-Path $root 'examples\product-launch'
$outFile = Join-Path $PSScriptRoot 'detach-out.txt'
$lines = New-Object System.Collections.Generic.List[string]

$args = '--user-data-dir="' + $ude + '" --no-sandbox "' + $deck + '"'
$p = Start-Process -FilePath $exe -ArgumentList $args -PassThru
$lines.Add('started pid=' + $p.Id)
Start-Sleep -Seconds 14
$alive = Get-Process -Id $p.Id -ErrorAction SilentlyContinue
$lines.Add('alive after 14s=' + [bool]$alive)
$log = Join-Path $env:LOCALAPPDATA 'PresenterDeck\boot.log'
if (Test-Path $log) { $lines.Add('boot.log tail: ' + ((Get-Content $log -Tail 4) -join ' | ')) }
Set-Content -LiteralPath $outFile -Value ($lines -join "`r`n") -Encoding utf8
Write-Output ($lines -join "`n")
