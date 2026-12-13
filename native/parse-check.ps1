$e = $null
$null = [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot 'agent.ps1'), [ref]$null, [ref]$e)
if ($e -and $e.Count -gt 0) { $e | Select-Object -First 3 | ForEach-Object { $_.Message } } else { 'PARSE OK' }
