param(
  [string]$Exe = '',
  [switch]$NoKill,
  [switch]$Quiet
)

$ErrorActionPreference = 'Continue'
Add-Type -AssemblyName System.Windows.Forms | Out-Null

function Msg([string]$text, [string]$title = 'PresenterDeck') {
  [System.Windows.Forms.MessageBox]::Show($text, $title, 'OK', 'Information') | Out-Null
}

if (-not $Exe) {
  $candidates = @(
    (Join-Path $PSScriptRoot 'PresenterDeck.exe'),
    (Join-Path $PSScriptRoot '..\dist\win-unpacked\PresenterDeck.exe'),
    'D:\PresenterDeck\PresenterDeck.exe'
  ) | Where-Object { Test-Path -LiteralPath $_ }
  $Exe = $candidates | Select-Object -First 1
}
if (-not $Exe -or -not (Test-Path -LiteralPath $Exe)) {
  Msg "找不到 PresenterDeck.exe。`r`n请把本脚本和 PresenterDeck.exe 放在同一目录，或用 -Exe 参数指定路径。"
  exit 1
}
$Exe = (Resolve-Path -LiteralPath $Exe).Path

$logDir = Join-Path $env:LOCALAPPDATA 'PresenterDeck'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$launchLog = Join-Path $logDir 'launcher.log'
function Log([string]$m) {
  try { Add-Content -LiteralPath $launchLog -Value ((Get-Date -Format 'HH:mm:ss') + '  ' + $m) -Encoding UTF8 } catch { }
}

$stale = @(Get-Process -Name 'PresenterDeck' -ErrorAction SilentlyContinue)
if ($stale.Count -gt 0) {
  Log ("stale instances: " + (($stale | ForEach-Object { [string]$_.Id }) -join ','))
  if (-not $NoKill) {
    $answer = [System.Windows.Forms.MessageBox]::Show(
      ("检测到 " + $stale.Count + " 个 PresenterDeck 进程还在运行（可能是上次没正常退出，或正在演示）。`r`n`r`n是否结束它们并重新启动？`r`n`r`n如果正在演示，请先点「否」，再回到演示窗口点「结束演示」。"),
      'PresenterDeck 已经在运行', 'YesNo', 'Question')
    if ($answer -ne 'Yes') { exit 0 }
  }
  foreach ($p in $stale) {
    try { Stop-Process -Id $p.Id -Force -ErrorAction Stop; Log ("killed " + $p.Id) } catch { Log ("kill failed " + $p.Id + " " + $_.Exception.Message) }
  }
  Start-Sleep -Seconds 2
}

$env:ELECTRON_ENABLE_LOGGING = '1'
$profileDir = Join-Path (Split-Path -LiteralPath $Exe) '.presenterdeck-data'
$tempDir = Join-Path $profileDir 'temp'
New-Item -ItemType Directory -Force -Path $tempDir | Out-Null
$settingsFile = Join-Path $profileDir 'settings.json'
$oldSettings = Join-Path $env:APPDATA 'presenterdeck\settings.json'
if (-not (Test-Path -LiteralPath $settingsFile) -and (Test-Path -LiteralPath $oldSettings)) {
  Copy-Item -LiteralPath $oldSettings -Destination $settingsFile
  Log 'copied existing settings into the portable profile'
}
$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = $Exe
$psi.Arguments = '--no-sandbox --user-data-dir="' + $profileDir + '"'
$psi.WorkingDirectory = Split-Path -LiteralPath $Exe
$psi.UseShellExecute = $false
$psi.EnvironmentVariables['TEMP'] = $tempDir
$psi.EnvironmentVariables['TMP'] = $tempDir
$wall = [System.Diagnostics.Stopwatch]::StartNew()
try {
  $p = [System.Diagnostics.Process]::Start($psi)
} catch {
  Log ('start failed: ' + $_.Exception.Message)
  Msg ("启动失败：`r`n" + $_.Exception.Message)
  exit 1
}
Log ("started pid=" + $p.Id + " exe=" + $Exe)
$exited = $p.WaitForExit(10000)
$wall.Stop()

if ($exited) {
  $msg = "程序启动后 " + $wall.ElapsedMilliseconds + " ms 就退出了（exit code " + $p.ExitCode + "）。`r`n`r`n"
  $boot = Join-Path $logDir 'boot.log'
  $tail = ''
  if (Test-Path -LiteralPath $boot) {
    $tail = (Get-Content -LiteralPath $boot -Tail 8 -ErrorAction SilentlyContinue) -join "`r`n"
  }
  $msg += "这通常说明启动被系统拦住了（SmartScreen / Smart App Control / 杀毒软件），或者配置目录不可写。`r`n`r`n"
  if ($tail) { $msg += "最近日志：`r`n" + $tail + "`r`n`r`n" }
  $msg += "日志目录：" + $logDir + "`r`n`r`n把这段内容截图发给我即可。"
  Log ("exited code=" + $p.ExitCode)
  if (-not $Quiet) { Msg $msg 'PresenterDeck 启动失败' }
  exit 2
}

Log 'running'
if (-not $Quiet) {
  # give the window a moment, then bring it to front
  Start-Sleep -Milliseconds 800
  try {
    $fresh = Get-Process -Id $p.Id -ErrorAction SilentlyContinue
    if ($fresh -and $fresh.MainWindowHandle -ne 0) {
      [void]([System.Windows.Forms.SendKeys]::SendWait('%%'))
    }
  } catch { }
}
exit 0
