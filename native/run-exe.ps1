$ErrorActionPreference = 'Continue'
$root = Split-Path $PSScriptRoot -Parent
$exe = Join-Path $root 'dist\PresenterDeck-0.1.0-portable.exe'
$deck = Join-Path $root 'examples\product-launch'
Start-Process -FilePath $exe -ArgumentList ('"' + $deck + '"') -WorkingDirectory (Split-Path $exe)
'spawned ' + $exe
