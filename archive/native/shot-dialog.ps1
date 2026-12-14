$ErrorActionPreference='Stop'
$out = Join-Path $PSScriptRoot '..\test\ppt-dialog.png'
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;using System.Text;using System.Runtime.InteropServices;using System.Drawing;
public class DG{
 [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWP f, IntPtr l);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
 [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
 [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
 [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
 [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr hdc, uint f);
 public struct RECT { public int L,T,R,B; }
 public delegate bool EnumWP(IntPtr h, IntPtr l);
 public static IntPtr Find(uint want){
  IntPtr found=IntPtr.Zero;
  EnumWindows((h,l)=>{ uint pid; GetWindowThreadProcessId(h,out pid); if(pid==want&&IsWindowVisible(h)){ var c=new StringBuilder(256); GetClassName(h,c,256); if(c.ToString()=="NUIDialog"){ found=h; return false; } } return true; }, IntPtr.Zero);
  return found;
 }
}
"@
$p = Get-Process POWERPNT | Select -First 1
$h = [DG]::Find([uint32]$p.Id)
if ($h -eq [IntPtr]::Zero) { 'no dialog'; exit }
$r = New-Object DG+RECT
[void][DG]::GetWindowRect($h, [ref]$r)
"rect=$($r.L),$($r.T),$($r.R),$($r.B)"
$w = $r.R - $r.L; $hh = $r.B - $r.T
if ($w -le 0 -or $hh -le 0) { 'bad rect'; exit }
$bmp = New-Object System.Drawing.Bitmap $w, $hh
$g = [System.Drawing.Graphics]::FromImage($bmp)
$hdc = $g.GetHdc()
[void][DG]::PrintWindow($h, $hdc, 2)
$g.ReleaseHdc($hdc); $g.Dispose()
$bmp.Save($out, [System.Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose()
"saved $out"
