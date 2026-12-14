param([int]$Pid_ = 0)
Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public class W {
  public delegate bool EP(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EP cb, IntPtr l);
  [DllImport("user32.dll")] public static extern int GetWindowThreadProcessId(IntPtr h, out int pid);
  [DllImport("user32.dll")] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetParent(IntPtr h);
}
"@
$target = $Pid_
$found = @()
$cb = [W+EP]{
  param($h, $l)
  $p = 0
  [void][W]::GetWindowThreadProcessId($h, [ref]$p)
  if ($p -eq $target) {
    $c = New-Object System.Text.StringBuilder 256
    [void][W]::GetClassName($h, $c, 256)
    $t = New-Object System.Text.StringBuilder 256
    [void][W]::GetWindowText($h, $t, 256)
    $script:found += ("hwnd=" + $h + " class=" + $c.ToString() + " visible=" + [W]::IsWindowVisible($h) + " title=" + $t.ToString())
  }
  return $true
}
[void][W]::EnumWindows($cb, [IntPtr]::Zero)
Write-Output ("pid=" + $target + " windows=" + $script:found.Count)
$script:found | ForEach-Object { Write-Output $_ }
