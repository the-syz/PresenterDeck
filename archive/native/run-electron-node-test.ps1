$root = Split-Path $PSScriptRoot -Parent
$env:ELECTRON_RUN_AS_NODE = '1'
$env:TEMP = 'D:\pd-temp'
$log = Join-Path $root 'native\en-test.log'
& (Join-Path $root 'node_modules\electron\dist\electron.exe') (Join-Path $root 'spike\test-agent.js') *> $log
"exit=$LASTEXITCODE" | Out-File -FilePath $log -Append -Encoding utf8
