$ErrorActionPreference = 'SilentlyContinue'
$out = @()
$p = @(Get-Process -Name 'POWERPNT' -ErrorAction SilentlyContinue)
$out += 'pn_count=' + $p.Count
$out += 'pn_ids=' + (($p | ForEach-Object { $_.Id }) -join ',')
$out += 'user=' + [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$out += 'session=' + (Get-Process -Id $PID).SessionId
$out += 'integrity=' + ([System.Security.Principal.WindowsIdentity]::GetCurrent().Groups | Where-Object { $_.Value -match '^S-1-16-' } | ForEach-Object { $_.Value })
$out += 'ppid=' + (Get-CimInstance Win32_Process -Filter "ProcessId=$PID").ParentProcessId
Set-Content -LiteralPath (Join-Path $PSScriptRoot 'probe-procs.log') -Value $out -Encoding UTF8
