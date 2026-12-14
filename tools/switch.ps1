param([ValidateSet('extend','clone','internal','external','status')][string]$Mode='status')
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$timer = [Diagnostics.Stopwatch]::StartNew()
$result = @{ok=$false; mode=$Mode; ms=0}
try {
  . (Join-Path $PSScriptRoot '../native/display-state.ps1')
  $before = Read-DisplayState
  $result.before = $before.screenCount
  if ($Mode -ne 'status' -and $before.mode -ne $Mode) {
    $exe = Join-Path $env:SystemRoot 'System32/DisplaySwitch.exe'
    $shell = New-Object -ComObject WScript.Shell
    $rc = $shell.Run(('"' + $exe + '" /' + $Mode), 1, $true)
    $result.exitCode = $rc
    if ($rc -ne 0) { throw ('DisplaySwitch 退出码 ' + $rc + '；尚未确认具体原因，请按 Win+P 手动切换。') }
    $deadline = $timer.ElapsedMilliseconds + 3000
    do {
      Start-Sleep -Milliseconds 150
      $current = [DisplayState]::Topology()
    } while ($current -ne $Mode -and $timer.ElapsedMilliseconds -lt $deadline)
  }
  $current = [DisplayState]::Topology()
  $result.actualMode = $current
  $result.screens = [System.Windows.Forms.Screen]::AllScreens.Count
  $result.ok = if ($Mode -eq 'status') { $null -ne $current } else { $current -eq $Mode }
  if (-not $result.ok) { $result.error = 'Windows 未确认目标显示拓扑；请按 Win+P 手动切换。' }
} catch { $result.error = $_.Exception.Message }
$result.ms = $timer.ElapsedMilliseconds
$result | ConvertTo-Json -Compress
if ($result.ok) { exit 0 } else { exit 3 }
