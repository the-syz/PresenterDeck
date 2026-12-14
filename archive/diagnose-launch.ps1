param(
  [string]$Exe = '',
  [switch]$NoDialog
)

$ErrorActionPreference = 'Continue'
$out = Join-Path $env:LOCALAPPDATA 'PresenterDeck'
New-Item -ItemType Directory -Force -Path $out | Out-Null
$log = Join-Path $out 'launch.log'
$lines = New-Object System.Collections.Generic.List[string]
function Say([string]$m) { $lines.Add($m); Write-Output $m }

Say ('== ' + (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'))
Say ('user     : ' + [System.Security.Principal.WindowsIdentity]::GetCurrent().Name)
$pr = New-Object System.Security.Principal.WindowsPrincipal([System.Security.Principal.WindowsIdentity]::GetCurrent())
Say ('elevated : ' + $pr.IsInRole([System.Security.Principal.WindowsBuiltInRole]::Administrator))
Say ('session  : ' + (Get-Process -Id $PID).SessionId)
Say ('TEMP     : ' + $env:TEMP)
Say ('APPDATA  : ' + (Join-Path $env:APPDATA 'PresenterDeck'))

if (-not $Exe) {
  $guess = @(
    (Join-Path $PSScriptRoot 'PresenterDeck.exe'),
    (Join-Path $PSScriptRoot 'dist\win-unpacked\PresenterDeck.exe'),
    (Join-Path $PSScriptRoot 'dist\PresenterDeck-0.1.0-x64\PresenterDeck.exe'),
    'D:\PresenterDeck\PresenterDeck.exe',
    'D:\pd-zip-test\PresenterDeck.exe'
  ) | Where-Object { Test-Path $_ } | Select-Object -First 1
  if (-not $guess) {
    Add-Type -AssemblyName System.Windows.Forms
    $dlg = New-Object System.Windows.Forms.OpenFileDialog
    $dlg.Title = '请选择 PresenterDeck.exe'
    $dlg.Filter = 'PresenterDeck.exe|PresenterDeck.exe|所有 exe|*.exe'
    if ($dlg.ShowDialog() -ne 'OK') { Say 'cancel: no exe selected'; exit 1 }
    $guess = $dlg.FileName
  }
  $Exe = $guess
}

Say ('exe      : ' + $Exe)
if (-not (Test-Path -LiteralPath $Exe)) {
  Say 'FAIL: exe 不存在（可能被杀毒软件/Defender 隔离，或路径写错）'
} else {
  $f = Get-Item -LiteralPath $Exe
  Say ('exe size : ' + $f.Length + ' bytes')
  Say ('exe time : ' + $f.LastWriteTime)
  Say ('zone ads : ' + (@(Get-Item -LiteralPath $Exe -Stream * -ErrorAction SilentlyContinue | Where-Object { $_.Stream -ne ':$DATA' } | ForEach-Object { $_.Stream }) -join ','))

  $others = @(Get-Process -Name 'PresenterDeck' -ErrorAction SilentlyContinue | Where-Object { $_.Id -ne $PID })
  Say ('running  : ' + $others.Count + ' instance(s) ' + (($others | ForEach-Object { [string]$_.Id + ':' + [string]$_.MainWindowTitle }) -join ' | '))

  $errLog = Join-Path $out 'launch-stderr.log'
  $outLog = Join-Path $out 'launch-stdout.log'
  Remove-Item $errLog, $outLog -ErrorAction SilentlyContinue
  $env:ELECTRON_ENABLE_LOGGING = '1'

  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $Exe
  $psi.Arguments = ''
  $psi.WorkingDirectory = Split-Path -LiteralPath $Exe
  $psi.UseShellExecute = $false
  $psi.RedirectStandardError = $true
  $psi.RedirectStandardOutput = $true
  $psi.CreateNoWindow = $true

  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  $p = [System.Diagnostics.Process]::Start($psi)
  $stdoutTask = $p.StandardOutput.ReadToEndAsync()
  $stderrTask = $p.StandardError.ReadToEndAsync()
  $exited = $p.WaitForExit(12000)
  $sw.Stop()

  Say ('started  : pid=' + $p.Id + ' exitedWithin12s=' + $exited + ' elapsed=' + $sw.ElapsedMilliseconds + 'ms')
  if ($exited) { Say ('exit code: ' + $p.ExitCode) }

  Start-Sleep -Milliseconds 500
  $eo = ''
  try { $eo = $stdoutTask.Result } catch { }
  $ee = ''
  try { $ee = $stderrTask.Result } catch { }
  if ($eo) { [System.IO.File]::WriteAllText($outLog, $eo) }
  if ($ee) { [System.IO.File]::WriteAllText($errLog, $ee) }
  Say ('stderr   : ' + [Math]::Min(600, $ee.Length) + ' chars -> ' + $errLog)

  $tail = ''
  if ($ee) { $tail = ($ee -split "`r?`n" | Where-Object { $_.Trim() } | Select-Object -Last 12) -join "`n" }
  if ($tail) { Say '--- stderr tail:'; Say $tail }

  $boot = Join-Path $out 'boot.log'
  if (Test-Path $boot) {
    Say '--- boot.log tail:'
    Say ((Get-Content -LiteralPath $boot -Tail 10) -join "`n")
  }
}

$all = ($lines -join "`r`n")
[System.IO.File]::WriteAllText($log, $all)
Write-Output ('log saved: ' + $log)

if (-not $NoDialog) {
  try {
    Add-Type -AssemblyName System.Windows.Forms
    [System.Windows.Forms.MessageBox]::Show($all, 'PresenterDeck 启动诊断（可直接截图发给我）', 'OK', 'Information') | Out-Null
  } catch { }
}
