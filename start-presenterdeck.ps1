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
$brokerScriptCandidates = @(
  (Join-Path $PSScriptRoot 'tools\display-broker.ps1'),
  (Join-Path $PSScriptRoot 'display-broker.ps1')
)
$brokerScript = $brokerScriptCandidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
$switchScript = Join-Path (Split-Path -LiteralPath $Exe) 'resources\tools\switch.ps1'
$broker = $null
$brokerPort = $null
$brokerToken = [guid]::NewGuid().ToString('N')
$readyFile = Join-Path $tempDir ($brokerToken + '.ready')
$portFile = Join-Path $tempDir ($brokerToken + '.port')
$brokerPidFile = Join-Path $logDir 'display-broker.pid'
if (Test-Path -LiteralPath $brokerPidFile) {
  $oldBrokerId = 0
  [void][int]::TryParse((Get-Content -LiteralPath $brokerPidFile -ErrorAction SilentlyContinue | Select-Object -First 1),[ref]$oldBrokerId)
  if ($oldBrokerId -gt 0) {
    $oldBrokerInfo = Get-CimInstance Win32_Process -Filter ('ProcessId=' + $oldBrokerId) -ErrorAction SilentlyContinue
    if ($oldBrokerInfo -and $oldBrokerInfo.CommandLine -like '*display-broker.ps1*') {
      Stop-Process -Id $oldBrokerId -Force -ErrorAction SilentlyContinue
      Log ('stopped old display broker pid=' + $oldBrokerId)
    }
  }
  Remove-Item -LiteralPath $brokerPidFile -Force -ErrorAction SilentlyContinue
}
if ((Test-Path -LiteralPath $switchScript) -and $brokerScript) {
  $brokerPsi = New-Object System.Diagnostics.ProcessStartInfo
  $brokerPsi.FileName = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$brokerPsi.Arguments = '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + $brokerScript + '" -Token "' + $brokerToken + '" -PortFile "' + $portFile + '" -SwitchScript "' + $switchScript + '" -ReadyFile "' + $readyFile + '"'
  $brokerPsi.WorkingDirectory = Split-Path -LiteralPath $Exe
  $brokerPsi.UseShellExecute = $false
  $brokerPsi.CreateNoWindow = $true
  $brokerPsi.EnvironmentVariables['TEMP'] = $tempDir
  $brokerPsi.EnvironmentVariables['TMP'] = $tempDir
  try {
    $broker = [System.Diagnostics.Process]::Start($brokerPsi)
    $deadline = (Get-Date).AddSeconds(5)
    while ((-not (Test-Path -LiteralPath $readyFile) -or -not (Test-Path -LiteralPath $portFile)) -and (Get-Date) -lt $deadline) {
      $broker.Refresh()
      if ($broker.HasExited) { break }
      Start-Sleep -Milliseconds 100
    }
    if ((Test-Path -LiteralPath $readyFile) -and (Test-Path -LiteralPath $portFile)) {
      $brokerPort = [int](Get-Content -LiteralPath $portFile -Raw)
      Set-Content -LiteralPath $brokerPidFile -Value $broker.Id -Encoding ASCII
      Log ('display broker ready pid=' + $broker.Id + ' port=' + $brokerPort)
    } else {
      Log 'display broker failed to become ready'
      try { if (-not $broker.HasExited) { Stop-Process -Id $broker.Id -Force } } catch {}
      $broker = $null
      $brokerPort = $null
    }
  } catch { Log ('display broker start failed: ' + $_.Exception.Message); $broker = $null; $brokerPort = $null }
} else { Log 'display broker or switch script is missing' }
$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = $Exe
$psi.Arguments = '--no-sandbox --user-data-dir="' + $profileDir + '"'
$psi.WorkingDirectory = Split-Path -LiteralPath $Exe
$psi.UseShellExecute = $false
$psi.EnvironmentVariables['TEMP'] = $tempDir
$psi.EnvironmentVariables['TMP'] = $tempDir
$psi.EnvironmentVariables.Remove('PD_DISPLAY_PORT')
if ($brokerPort) {
  $psi.Arguments += ' --pd-display-port=' + $brokerPort + ' --pd-display-token=' + $brokerToken
}
$wall = [System.Diagnostics.Stopwatch]::StartNew()
try {
  $p = [System.Diagnostics.Process]::Start($psi)
} catch {
  Log ('start failed: ' + $_.Exception.Message)
  if ($broker) { try { $broker.Kill() } catch {} }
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
  if ($broker -and -not $broker.HasExited) { Stop-Process -Id $broker.Id -Force -ErrorAction SilentlyContinue }
  Remove-Item -LiteralPath $brokerPidFile -Force -ErrorAction SilentlyContinue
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
if ($broker) {
  $p.WaitForExit()
  Log ('application exited code=' + $p.ExitCode)
  try { if (-not $broker.HasExited) { Stop-Process -Id $broker.Id -Force -ErrorAction Stop } } catch {}
  Remove-Item -LiteralPath $brokerPidFile -Force -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath $readyFile -Force -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath $portFile -Force -ErrorAction SilentlyContinue
}
exit 0
