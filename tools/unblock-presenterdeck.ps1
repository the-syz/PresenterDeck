param([string]$Path = '')
$ErrorActionPreference = 'Stop'
if (-not $Path) { $Path = Split-Path -Parent $PSScriptRoot }
$targets = @(
  (Join-Path $Path 'PresenterDeck.exe'),
  (Join-Path $Path 'PresenterDeck-0.1.0-portable.exe'),
  (Join-Path $Path 'win-unpacked\PresenterDeck.exe')
) | Where-Object { Test-Path -LiteralPath $_ }
if (-not $targets) { throw '找不到 PresenterDeck.exe 或绿色包。' }
foreach ($target in $targets) {
  try { Unblock-File -LiteralPath $target -ErrorAction SilentlyContinue } catch {}
  Write-Host ('已解除阻止: ' + $target)
}
Write-Host '如果仍显示 SmartScreen，请在文件属性中勾选“解除锁定”。正式分发需要代码签名。'
