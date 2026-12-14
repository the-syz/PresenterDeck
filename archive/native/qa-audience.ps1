$ErrorActionPreference = 'Continue'
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class W {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern IntPtr FindWindow(string cls, string title);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
}
"@

$title = 'PresenterDeck — 观众屏'
$h = [W]::FindWindow($null, $title)
if ($h -eq [IntPtr]::Zero) { 'window not found'; exit 1 }
$r = New-Object W+RECT
[W]::GetWindowRect($h, [ref]$r) | Out-Null
"rect=$($r.Left),$($r.Top),$($r.Right-$r.Left),$($r.Bottom-$r.Top)"

$screens = [System.Windows.Forms.Screen]::AllScreens | ForEach-Object { "$($_.DeviceName)@$($_.Bounds.X),$($_.Bounds.Y) $($_.Bounds.Width)x$($_.Bounds.Height)" }
"screens=" + ($screens -join ' | ')

[W]::SetForegroundWindow($h) | Out-Null
Start-Sleep -Milliseconds 500
[System.Windows.Forms.SendKeys]::SendWait(' ')
Start-Sleep -Milliseconds 900
[System.Windows.Forms.SendKeys]::SendWait(' ')
Start-Sleep -Milliseconds 900
'keys sent'
