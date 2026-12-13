param([ValidateSet('extend', 'clone', 'internal', 'external', 'status')][string]$Mode = 'status')

$ErrorActionPreference = 'Continue'
Add-Type -AssemblyName System.Windows.Forms

function ScreenCount {
  try { return [System.Windows.Forms.Screen]::AllScreens.Count } catch { return -1 }
}

$sw = [Diagnostics.Stopwatch]::StartNew()
$before = ScreenCount

if ($Mode -eq 'status') {
  $sw.Stop()
  '{"ok":true,"mode":"status","screens":' + $before + ',"ms":' + $sw.ElapsedMilliseconds + '}'
  exit 0
}

# 实测唯一稳定的调用方式：WScript.Shell.Run(SW_SHOWNORMAL, waitOnReturn)
# （直接调用 DisplaySwitch.exe / Start-Process / ShellExecuteEx 都不切）
$err = $null
try {
  $shell = New-Object -ComObject WScript.Shell
  $null = $shell.Run("DisplaySwitch.exe /$Mode", 1, $true)
} catch {
  $err = $_.Exception.Message
}

$n = $before
for ($i = 0; $i -lt 25; $i++) {
  Start-Sleep -Milliseconds 200
  $n = ScreenCount
  if ($Mode -eq 'extend') { if ($n -ge 2) { break } }
  else { if ($n -le 1) { break } }
  $n = ScreenCount
}
$sw.Stop()
$ok = if ($Mode -eq 'extend') { $n -ge 2 } else { $n -le 1 }
$json = '{"ok":' + $ok.ToString().ToLower() + ',"mode":"' + $Mode + '","before":' + $before + ',"screens":' + $n + ',"ms":' + $sw.ElapsedMilliseconds
if ($err) { $json += ',"error":"' + ($err -replace '\\', '\\' -replace '"', '\"') + '"' }
$json += '}'
$json
if ($ok) { exit 0 } else { exit 3 }
