$root = Split-Path $PSScriptRoot -Parent
$n = 0
Get-ChildItem -LiteralPath (Join-Path $root 'dist') -Recurse -File -ErrorAction SilentlyContinue | ForEach-Object {
  $n++
  try { Unblock-File -LiteralPath $_.FullName -ErrorAction SilentlyContinue } catch { }
}
Write-Host ('[unblock] processed ' + $n + ' files under dist')
