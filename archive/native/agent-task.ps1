param([string]$Root)
$ErrorActionPreference = 'Stop'
# Runs inside the scheduled task "PresenterdeckAgent": reads the request file
# written by the Electron app and starts the JSON agent on a loopback port.
if (-not $Root) { $Root = Split-Path $PSScriptRoot -Parent }
$reqFile = Join-Path $PSScriptRoot 'agent-request.json'
$agent = Join-Path $PSScriptRoot 'agent.ps1'
if (-not (Test-Path $reqFile)) { exit 1 }
$req = Get-Content -LiteralPath $reqFile -Raw | ConvertFrom-Json
if (-not $req.port) { exit 2 }
$ps = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$argList = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $agent, '-Port', [string]$req.port, '-PortFile', [string]$req.portFile)
& $ps @argList
