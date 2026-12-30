param([string]$Folder = '')

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms | Out-Null

$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$exe = Join-Path $here 'PresenterDeck.exe'
$fallback = Join-Path $here '启动.cmd'
# The normal shortcut goes straight to the app exe (and therefore its embedded
# icon). The bundled command launcher is only a recovery path if the exe is
# missing or refused by the machine's application-control policy.
$target = if (Test-Path -LiteralPath $exe) { $exe } elseif (Test-Path -LiteralPath $fallback) { $fallback } else { '' }
if (-not $target) {
  [System.Windows.Forms.MessageBox]::Show("没有在这个文件夹里找到 PresenterDeck.exe 或 启动.cmd。`r`n请先完整解压 zip 包，不要只复制单个文件。", '创建快捷方式', 'OK', 'Warning') | Out-Null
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
$lnk.TargetPath = $target
$lnk.WorkingDirectory = $here
if ($target -eq $exe) {
  $lnk.WindowStyle = 1
  $lnk.IconLocation = $exe + ',0'
  $lnk.Description = 'PresenterDeck'
} else {
  $lnk.WindowStyle = 7
  $lnk.Description = 'PresenterDeck（兼容启动）'
}
$lnk.Save()

if (-not $env:PD_NO_MSG) {
  [System.Windows.Forms.MessageBox]::Show(("已创建快捷方式：`r`n" + $shortcut + "`r`n`r`n它指向：" + $target), '创建快捷方式', 'OK', 'Information') | Out-Null
}
