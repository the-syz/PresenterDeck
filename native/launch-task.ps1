param(
    [Parameter(Mandatory = $true)][string]$Script,
    [string[]]$ScriptArgs = @()
)
$full = $Script
if (-not [System.IO.Path]::IsPathRooted($full)) { $full = Join-Path $PSScriptRoot $Script }
$cfg = @{ script = (Resolve-Path $full).Path; args = $ScriptArgs } | ConvertTo-Json -Compress
Set-Content -LiteralPath (Join-Path $PSScriptRoot 'launch.json') -Value $cfg -Encoding UTF8
$out = schtasks /run /tn PDLauncher 2>&1
Write-Output ($out -join ' ')
