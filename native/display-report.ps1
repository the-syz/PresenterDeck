# 显示环境诊断：把“这块屏到底是不是扩展出来的第二桌面”讲清楚。
# 用法：双击 tools\显示诊断.cmd（或 powershell -File display-report.ps1 -Out report.txt）
param([string]$Out = '')

$ErrorActionPreference = 'Continue'
$lines = New-Object System.Collections.Generic.List[string]
function A($t) { $lines.Add([string]$t) | Out-Null }

Add-Type -AssemblyName System.Windows.Forms -ErrorAction SilentlyContinue

A ('时间: ' + (Get-Date).ToString('yyyy-MM-dd HH:mm:ss'))
A ('计算机: ' + $env:COMPUTERNAME + '   用户: ' + $env:USERNAME)

A ''
A '=== 1) Windows 看到的“桌面/屏幕” ==='
$screens = @()
try { $screens = [System.Windows.Forms.Screen]::AllScreens } catch { A ('读取失败: ' + $_.Exception.Message) }
A ('屏幕数量: ' + $screens.Count + '   虚拟桌面: ' + [System.Windows.Forms.SystemInformation]::VirtualScreen)
foreach ($s in $screens) {
  A ('  - ' + $s.DeviceName + '  bounds=' + $s.Bounds + '  primary=' + $s.Primary)
}
if ($screens.Count -ge 2) { A '  => Windows 认为这里是“两块独立桌面”，可以扩展。' }
else { A '  => 只有一块桌面：这时任何程序都切不出扩展，只能由采集端/传屏器自己出两路。' }

A ''
A '=== 2) 显卡与显示适配器 ==='
try {
  Get-CimInstance Win32_VideoController | ForEach-Object {
    A ('  ' + $_.Name + '  status=' + $_.Status + '  mode=' + $_.VideoModeDescription + '  driver=' + $_.DriverVersion)
  }
} catch { A ('  读取失败: ' + $_.Exception.Message) }

A ''
A '=== 3) 显示器（EDID / 连接类型） ==='
try {
  $ids = Get-CimInstance -Namespace root\wmi -ClassName WmiMonitorID -ErrorAction Stop
  foreach ($m in $ids) {
    $name = -join ($m.UserFriendlyName | Where-Object { $_ -gt 0 } | ForEach-Object { [char]$_ })
    $manu = -join ($m.ManufacturerName | Where-Object { $_ -gt 0 } | ForEach-Object { [char]$_ })
    $active = if ($m.PSObject.Properties['Active']) { $m.Active } else { 'n/a' }
    A ('  ' + $name + '  厂商=' + $manu + '  Active=' + $active + '  instance=' + $m.InstanceName)
  }
} catch { A ('  EDID 读取失败: ' + $_.Exception.Message) }
try {
  Get-CimInstance -Namespace root\wmi -ClassName WmiMonitorConnectionParams -ErrorAction Stop | ForEach-Object {
    $t = $_.VideoOutputTechnology
    $len = if ($null -ne $_.VideoOutputTechnology) { $t } else { $null }
    $meaning = switch ([int64]$len) {
      0 { 'VGA' } 1 { 'S-Video' } 2 { 'Composite' } 3 { 'Component' } 4 { 'DVI' } 5 { 'HDMI' }
      6 { 'LVDS(内屏)' } 8 { 'D-Jpn' } 9 { 'SDI' } 10 { 'DisplayPort(外接)' } 11 { 'DisplayPort(内嵌)' }
      12 { 'UDI' } 13 { 'UDI 内嵌' } 2147483648 { 'Microsoft 基础显示/虚拟屏' }
      0x80000000 { 'Microsoft 基础显示/虚拟屏' } 0xFFFFFFFF { '其他/无线' }
      default { 'code=' + $t }
    }
    A ('  连接类型: ' + $meaning + '  instance=' + $_.InstanceName)
  }
} catch { A ('  连接类型读取失败: ' + $_.Exception.Message) }

A ''
A '=== 4) 显示拓扑（QueryDisplayConfig） ==='
$ccd = @'
using System;
using System.Runtime.InteropServices;
public class PDDIAG {
  [DllImport("user32.dll")] public static extern int GetDisplayConfigBufferSizes(uint flags, out uint numPath, out uint numMode);
  [DllImport("user32.dll")] public static extern int QueryDisplayConfig(uint flags, ref uint numPath, IntPtr paths, ref uint numMode, IntPtr modes, IntPtr currentTopologyId);
  [DllImport("user32.dll")] public static extern int DisplayConfigGetDeviceInfo(IntPtr packet);
}
'@
try {
  Add-Type -TypeDefinition $ccd
  [uint32]$fp = 0; [uint32]$fm = 0
  $rc = [PDDIAG]::GetDisplayConfigBufferSizes(0x2, [ref]$fp, [ref]$fm)
  A ('  buffer rc=' + $rc + '  paths=' + $fp + '  modes=' + $fm)
  A ('  （paths=2 且 Windows 只报 1 块屏 → 拓扑里是复制；paths>=2 且 2 块屏 → 真扩展）')
} catch { A ('  CCD 读取失败: ' + $_.Exception.Message) }

A ''
A '=== 5) 无线/投屏相关进程 ==='
$hits = Get-Process -ErrorAction SilentlyContinue | Where-Object {
  $_.ProcessName -match 'Miracast|WUDF|Wireless|Connect|Project|ScreenBeam|EZCast|BenQ|InstaShare|AirServer|DisplayLink|IddSample|usbmmidd|MiracastView'
} | Select-Object -First 20
if ($hits) { $hits | ForEach-Object { A ('  ' + $_.ProcessName + ' (pid ' + $_.Id + ')') } } else { A '  （没发现明显的无线投屏相关进程）' }

A ''
A '=== 6) 结论提示 ==='
if ($screens.Count -ge 2) {
  A '  Windows 本身就当两块屏用：程序切“扩展”应该能成；若 Win+P 里点扩展又跳回复制，多半是传屏器/接收端只支持镜像。'
} else {
  A '  只有一块桌面：传屏器如果是“镜像型”（把发送端画面整屏复制给大屏），Windows 端永远只有一块屏，程序无法切扩展。'
  A '  解决：① 在传屏器/接收端里选“扩展”模式（若支持）；② 或改用单屏演讲者小窗（设置里勾“单屏时也显示演讲者窗口”）。'
}
A ''
A '=== 7) Win+P 当前状态（手工确认） ==='
A '  按 Win+P 看是否列出“复制/扩展”：能选扩展且两块屏内容不同 = 支持扩展；选扩展后自动跳回复制 = 接收端只镜像。'

$text = $lines -join "`r`n"
if (-not $Out) {
  $Out = Join-Path (Split-Path $PSScriptRoot -Parent) '显示诊断报告.txt'
}
try {
  Set-Content -LiteralPath $Out -Value $text -Encoding UTF8
  Write-Output ('已写入: ' + $Out)
} catch {
  Write-Output $text
}
Write-Output '----'
Write-Output $text
