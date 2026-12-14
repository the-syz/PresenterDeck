$ErrorActionPreference = 'Continue'
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class CCD2 {
  [StructLayout(LayoutKind.Sequential)] public struct LUID { public uint Low; public int High; }
  [StructLayout(LayoutKind.Sequential)] public struct PATH_SOURCE_INFO { public LUID adapterId; public uint id; public uint modeIdx; public uint statusFlags; }
  [StructLayout(LayoutKind.Sequential)] public struct PATH_TARGET_INFO { public LUID adapterId; public uint id; public uint modeIdx; public uint statusFlags; }
  [StructLayout(LayoutKind.Sequential)] public struct DISPLAYCONFIG_PATH_INFO { public PATH_SOURCE_INFO sourceInfo; public PATH_TARGET_INFO targetInfo; public uint flags; }
  [StructLayout(LayoutKind.Sequential)] public struct DISPLAYCONFIG_MODE_INFO { public uint infoType; public uint id; public LUID adapterId; public ulong x; public ulong y; public ulong z; public ulong w; public ulong v; }
  [DllImport("user32.dll")] public static extern int GetDisplayConfigBufferSizes(uint flags, out uint numPath, out uint numMode);
  [DllImport("user32.dll")] public static extern int QueryDisplayConfig(uint flags, ref uint numPath, [Out] DISPLAYCONFIG_PATH_INFO[] paths, ref uint numMode, [Out] DISPLAYCONFIG_MODE_INFO[] modes, IntPtr currentTopologyId);
  [DllImport("user32.dll")] public static extern int SetDisplayConfig(uint numPath, [In] DISPLAYCONFIG_PATH_INFO[] paths, uint numMode, [In] DISPLAYCONFIG_MODE_INFO[] modes, uint flags);
}
"@
$p = 0; $m = 0
$rc = [CCD2]::GetDisplayConfigBufferSizes(2, [ref]$p, [ref]$m)   # QDC_ONLY_ACTIVE_PATHS
"buffer rc=$rc paths=$p modes=$m"
$paths = New-Object CCD2+DISPLAYCONFIG_PATH_INFO[] $p
$modes = New-Object CCD2+DISPLAYCONFIG_MODE_INFO[] $m
$pp = $p; $mm = $m
$rc2 = [CCD2]::QueryDisplayConfig(2, [ref]$pp, $paths, [ref]$mm, $modes, [IntPtr]::Zero)
"query rc=$rc2 gotPaths=$pp"
for ($i = 0; $i -lt $pp; $i++) {
  "  path{0} srcId={1} tgtId={2} flags=0x{3:X} srcStatus=0x{4:X} tgtStatus=0x{5:X}" -f $i, $paths[$i].sourceInfo.id, $paths[$i].targetInfo.id, $paths[$i].flags, $paths[$i].sourceInfo.statusFlags, $paths[$i].targetInfo.statusFlags
}
# 只做 apply 当前配置，看看权限
$rc3 = [CCD2]::SetDisplayConfig($pp, $paths, $mm, $modes, 0x80)  # SDC_APPLY
"apply-current rc=$rc3"
# 尝试 extend
$rc4 = [CCD2]::SetDisplayConfig(0, $null, 0, $null, 0x94)  # SUPPLIED|EXTEND|APPLY
"extend-supplied rc=$rc4"
$rc5 = [CCD2]::SetDisplayConfig($pp, $paths, $mm, $modes, 0x94)
"extend-with-paths rc=$rc5"

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class CCD3 {
  [DllImport("user32.dll", SetLastError=true)] public static extern int SetDisplayConfig(uint pc, IntPtr paths, uint mc, IntPtr modes, uint flags);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
}
"@
foreach ($f in 0x94, 0x84, 0x14, 0x04) {
  $r = [CCD3]::SetDisplayConfig(0, [IntPtr]::Zero, 0, [IntPtr]::Zero, $f)
  "try0x{0:X2} -> rc={1} screens={2}" -f $f, $r, ([System.Windows.Forms.Screen]::AllScreens).Count
  Start-Sleep -Milliseconds 1200
}
