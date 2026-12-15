param([string]$Folder = '')

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms | Out-Null

$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$launcher = Join-Path $here '启动.cmd'
$exe = Join-Path $here 'PresenterDeck.exe'
if (-not (Test-Path -LiteralPath $launcher)) {
  [System.Windows.Forms.MessageBox]::Show("没有在这个文件夹里找到 启动.cmd。`r`n请先完整解压 zip 包，不要只复制单个文件。", '创建快捷方式', 'OK', 'Warning') | Out-Null
  exit 1
}
if (-not $Folder) { $Folder = [Environment]::GetFolderPath('Desktop') }
if (-not $Folder -or -not (Test-Path -LiteralPath $Folder)) {
  [System.Windows.Forms.MessageBox]::Show("找不到桌面文件夹，无法创建快捷方式。", '创建快捷方式', 'OK', 'Warning') | Out-Null
  exit 1
}

$shortcut = Join-Path $Folder 'PresenterDeck.lnk'
$ws = New-Object -ComObject WScript.Shell
$lnk = $ws.CreateShortcut($shortcut)
$lnk.TargetPath = $launcher
$lnk.WorkingDirectory = $here
$lnk.WindowStyle = 7
if (Test-Path -LiteralPath $exe) { $lnk.IconLocation = $exe + ',0' }
$lnk.Description = 'PresenterDeck（本包 启动.cmd）'
$lnk.Save()

if (-not $env:PD_NO_MSG) {
  [System.Windows.Forms.MessageBox]::Show(("已创建快捷方式：`r`n" + $shortcut + "`r`n`r`n它指向：" + $launcher), '创建快捷方式', 'OK', 'Information') | Out-Null
}
