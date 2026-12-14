$root = Split-Path $PSScriptRoot -Parent
$exe = Join-Path $root 'node_modules\electron\dist\electron.exe'
$script = Join-Path $root 'spike\hello.js'
$log = Join-Path $root 'spike\task.log'
$env:ELECTRON_RUN_AS_NODE = ''
$env:ELECTRON_ENABLE_LOGGING = '1'
Set-Location $root
& $exe --no-sandbox $script *> $log
"exit=$LASTEXITCODE" | Add-Content $log
