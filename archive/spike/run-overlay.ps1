$root = Split-Path $PSScriptRoot -Parent
$exe = Join-Path $root 'node_modules\electron\dist\electron.exe'
$js = Join-Path $root 'spike\overlay.js'
$log = Join-Path $root 'spike\electron-stdio.log'
$userData = Join-Path $root '.userdata'
$env:ELECTRON_RUN_AS_NODE = ''
$env:ELECTRON_ENABLE_LOGGING = '1'
Set-Location $root
& $exe --no-sandbox --user-data-dir="$userData" $js --dur=45000 *> $log
