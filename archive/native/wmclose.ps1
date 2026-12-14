param([Parameter(Mandatory=$true)][long]$Hwnd)
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class WM {
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
}
"@
$r = [WM]::PostMessage([IntPtr]::new($Hwnd), 0x0010, [IntPtr]::Zero, [IntPtr]::Zero)
"posted=" + $r
