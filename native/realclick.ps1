param([int]$X = 3500, [int]$Y = 500)
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class MC {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, int dx, int dy, uint d, IntPtr e);
}
"@
[MC]::SetCursorPos($X, $Y) | Out-Null
Start-Sleep -Milliseconds 250
[MC]::mouse_event(0x0002, 0, 0, 0, [IntPtr]::Zero)
Start-Sleep -Milliseconds 60
[MC]::mouse_event(0x0004, 0, 0, 0, [IntPtr]::Zero)
"clicked $X,$Y"
