param([long]$Hwnd)
Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public class CW {
  public delegate bool EP(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr parent, EP cb, IntPtr l);
  [DllImport("user32.dll")] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr h, int cmd);
}
"@
$items = @()
$cb = [CW+EP]{
  param($h, $l)
  $c = New-Object System.Text.StringBuilder 256
  [void][CW]::GetClassName($h, $c, 256)
  $t = New-Object System.Text.StringBuilder 512
  [void][CW]::GetWindowText($h, $t, 512)
  $script:items += ("hwnd=" + $h + " class=" + $c.ToString() + " vis=" + [CW]::IsWindowVisible($h) + " text=" + $t.ToString())
  return $true
}
[void][CW]::EnumChildWindows([IntPtr]$Hwnd, $cb, [IntPtr]::Zero)
$items | Where-Object { $_ -notmatch 'text=\s*$' -or $_ -match 'Button|Edit|Link|Pane' } | ForEach-Object { Write-Output $_ }
Write-Output ("total=" + $items.Count)
