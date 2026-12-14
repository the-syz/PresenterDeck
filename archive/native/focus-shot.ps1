param([long]$Hwnd)
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class Fg {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  public struct RECT { public int L, T, R, B; }
}
"@
$h = [IntPtr]$Hwnd
[void][Fg]::ShowWindow($h, 5)
[void][Fg]::BringWindowToTop($h)
[void][Fg]::SetForegroundWindow($h)
Start-Sleep -Milliseconds 700
Add-Type -AssemblyName System.Windows.Forms
$b = [System.Windows.Forms.SystemInformation]::VirtualScreen
$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($b.X, $b.Y, 0, 0, $bmp.Size)
$out = Join-Path (Split-Path $PSScriptRoot -Parent) 'test\ppt-dialog.png'
$bmp.Save($out, [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()
$r = New-Object Fg+RECT
[void][Fg]::GetWindowRect($h, [ref]$r)
Write-Output ("saved=" + $out + " rect=" + $r.L + "," + $r.T + "," + $r.R + "," + $r.B)
