param(
  [string]$TitleLike = '观众屏',
  [string]$Keys = ' ',
  [int]$Times = 2
)
$ErrorActionPreference = 'Continue'
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public class WN {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowTextW(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassNameW(IntPtr h, StringBuilder s, int n);
  public static List<IntPtr> Find(string like) {
    var res = new List<IntPtr>();
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h)) return true;
      var sb = new StringBuilder(512);
      GetWindowTextW(h, sb, 512);
      var t = sb.ToString();
      if (t.IndexOf(like, StringComparison.OrdinalIgnoreCase) >= 0) res.Add(h);
      return true;
    }, IntPtr.Zero);
    return res;
  }
}
"@
$wins = [WN]::Find($TitleLike)
"found=" + $wins.Count
if ($wins.Count -eq 0) { exit 1 }
$h = $wins[0]
[WN]::ShowWindow($h, 9) | Out-Null
[WN]::SetForegroundWindow($h) | Out-Null
Start-Sleep -Milliseconds 600
$cls = New-Object System.Text.StringBuilder 256
[WN]::GetClassNameW($h, $cls, 256) | Out-Null
"hwnd=$h class=$cls foreground=" + ([WN]::GetForegroundWindow() -eq $h)
for ($i = 0; $i -lt $Times; $i++) {
  [System.Windows.Forms.SendKeys]::SendWait($Keys)
  Start-Sleep -Milliseconds 800
}
'keys sent'
