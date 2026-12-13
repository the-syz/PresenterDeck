$ErrorActionPreference = 'Continue'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class CCD3 {
  [DllImport("user32.dll")] public static extern int SetDisplayConfig(uint pc, IntPtr paths, uint mc, IntPtr modes, uint flags);
  [DllImport("user32.dll")] public static extern int GetDisplayConfigBufferSizes(uint flags, out uint numPath, out uint numMode);
}
'@
Add-Type -AssemblyName System.Windows.Forms

function Snap() {
  return ((Get-Process -Id $PID).SessionId.ToString() + ' screens=' + ([System.Windows.Forms.Screen]::AllScreens.Count) + ' [' + ((([System.Windows.Forms.Screen]::AllScreens | ForEach-Object { $_.DeviceName })) -join ',') + ']')
}

function TryFlags([string]$name, [uint32]$f) {
  $rc = [CCD3]::SetDisplayConfig(0, [IntPtr]::Zero, 0, [IntPtr]::Zero, $f)
  Start-Sleep -Milliseconds 1800
  Write-Output ("{0} flags=0x{1:X2} rc={2} {3}" -f $name, $f, $rc, (Snap))
}

Write-Output ('start ' + (Snap))
TryFlags 'extend+supplied'        (0x10 -bor 0x4 -bor 0x80)
TryFlags 'extend+apply'           (0x4 -bor 0x80)
TryFlags 'extend+dbcurrent+apply' (0x4 -bor 0x40 -bor 0x80)
TryFlags 'supplied+extend+useSup' (0x10 -bor 0x4 -bor 0x20 -bor 0x80)
Write-Output ('end ' + (Snap))
