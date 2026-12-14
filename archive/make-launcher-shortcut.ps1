param([string]$Target = '')

$ErrorActionPreference = 'Continue'
if (-not $Target) { $Target = $PSScriptRoot }
if (-not (Test-Path -LiteralPath (Join-Path $Target 'PresenterDeck.exe'))) {
  Add-Type -AssemblyName System.Windows.Forms | Out-Null
  [System.Windows.Forms.MessageBox]::Show(
    "没有在这个文件夹里找到 PresenterDeck.exe。`r`n请把本脚本放到 PresenterDeck.exe 所在目录后再运行。",
    '创建快捷方式', 'OK', 'Warning') | Out-Null
  exit 1
}

$ps = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$launcher = Join-Path $Target 'start-presenterdeck.ps1'
if (-not (Test-Path -LiteralPath $launcher)) {
  Add-Type -AssemblyName System.Windows.Forms | Out-Null
  [System.Windows.Forms.MessageBox]::Show(
    "缺少 start-presenterdeck.ps1。`r`n请解压完整的 zip 包（里面有这个文件），不要只复制 exe。",
    '创建快捷方式', 'OK', 'Warning') | Out-Null
  exit 1
}

$ws = New-Object -ComObject WScript.Shell
$made = @()

function New-Lnk([string]$path) {
  $lnk = $ws.CreateShortcut($path)
  $lnk.TargetPath = $ps
  $lnk.Arguments = '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + $launcher + '"'
  $lnk.WorkingDirectory = $Target
  $lnk.IconLocation = (Join-Path $Target 'PresenterDeck.exe') + ',0'
  $lnk.WindowStyle = 7
  $lnk.Description = 'PresenterDeck（启动器，绕过 SmartScreen 拦截）'
  $lnk.Save()
}

$local = Join-Path $Target 'PresenterDeck 启动器.lnk'
New-Lnk $local
$made += $local

try {
  $desktop = [Environment]::GetFolderPath('Desktop')
  if ($desktop -and (Test-Path -LiteralPath $desktop)) {
    $d = Join-Path $desktop 'PresenterDeck.lnk'
    New-Lnk $d
    $made += $d
  }
} catch { }

Add-Type -AssemblyName System.Windows.Forms | Out-Null
[System.Windows.Forms.MessageBox]::Show(
  ("已创建：`r`n" + ($made -join "`r`n") + "`r`n`r`n以后双击这个快捷方式即可启动（和 启动.cmd 等价，但不会弹出黑色命令行窗口）。"),
  '创建快捷方式', 'OK', 'Information') | Out-Null
