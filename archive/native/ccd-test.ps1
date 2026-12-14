param([string]$Out = '')
$ErrorActionPreference = 'Continue'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class CCD2 {
  [DllImport("user32.dll")] public static extern int SetDisplayConfig(uint pc, IntPtr paths, uint mc, IntPtr modes, uint flags);
  [DllImport("user32.dll")] public static extern int GetDisplayConfigBufferSizes(uint flags, out uint numPath, out uint numMode);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern bool GetSystemMetrics(int index);
}
'@

$SDC_TOPOLOGY_INTERNAL = 0x1
$SDC_TOPOLOGY_CLONE = 0x2
$SDC_TOPOLOGY_EXTEND = 0x4
$SDC_TOPOLOGY_EXTERNAL = 0x8
$SDC_TOPOLOGY_SUPPLIED = 0x10
$SDC_APPLY = 0x80

function Info($tag) {
  $np = 0; $nm = 0
  $rc = [CCD2]::GetDisplayConfigBufferSizes(2, [ref]$np, [ref]$nm)
  $screens = [System.Windows.Forms.Screen]::AllScreens
  return ("{0} buffers rc={1} paths={2} modes={3} screens={4} [{5}]" -f $tag, $rc, $np, $nm, $screens.Count, (($screens | ForEach-Object { $_.DeviceName + ':' + $_.Bounds.Width + 'x' + $_.Bounds.Height }) -join ' '))
}

Add-Type -AssemblyName System.Windows.Forms
$log = New-Object System.Collections.Generic.List[string]
$log.Add((Info 'before'))

$rcExtend = [CCD2]::SetDisplayConfig(0, [IntPtr]::Zero, 0, [IntPtr]::Zero, ($SDC_TOPOLOGY_SUPPLIED -bor $SDC_TOPOLOGY_EXTEND -bor $SDC_APPLY))
$log.Add("extend rc=$rcExtend")
Start-Sleep -Milliseconds 2500
$log.Add((Info 'after-extend'))

$rcClone = [CCD2]::SetDisplayConfig(0, [IntPtr]::Zero, 0, [IntPtr]::Zero, ($SDC_TOPOLOGY_SUPPLIED -bor $SDC_TOPOLOGY_CLONE -bor $SDC_APPLY))
$log.Add("clone rc=$rcClone")
Start-Sleep -Milliseconds 2500
$log.Add((Info 'after-clone'))

$rcBack = [CCD2]::SetDisplayConfig(0, [IntPtr]::Zero, 0, [IntPtr]::Zero, ($SDC_TOPOLOGY_SUPPLIED -bor $SDC_TOPOLOGY_EXTEND -bor $SDC_APPLY))
$log.Add("extend-back rc=$rcBack")
Start-Sleep -Milliseconds 2500
$log.Add((Info 'after-back'))

$text = ($log -join "`n")
if ($Out) { Set-Content -LiteralPath $Out -Value $text -Encoding utf8 }
Write-Output $text
