$root = Split-Path $PSScriptRoot -Parent
$node = 'D:\Program Files\nodejs\node.exe'
if (-not (Test-Path -LiteralPath $node)) { $node = (Get-Command node.exe).Source }
& $node (Join-Path $root 'spike\test-agent.js')
