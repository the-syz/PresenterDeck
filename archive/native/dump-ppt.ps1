$ErrorActionPreference='Stop'
Add-Type @"
using System;using System.Text;using System.Runtime.InteropServices;using System.Collections.Generic;
public class DW{
 [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWP f, IntPtr l);
 [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr p, EnumWP f, IntPtr l);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
 [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
 [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
 public delegate bool EnumWP(IntPtr h, IntPtr l);
 public static List<string> Dump(uint want){
  var r=new List<string>();
  EnumWindows((h,l)=>{ uint pid; GetWindowThreadProcessId(h,out pid); if(pid==want){
    var c=new StringBuilder(256); var t=new StringBuilder(256);
    GetClassName(h,c,256); GetWindowText(h,t,256);
    r.Add("TOP " + c + " | " + t + " | vis=" + IsWindowVisible(h));
    EnumChildWindows(h,(ch,cl)=>{ var cc=new StringBuilder(256); var tt=new StringBuilder(256); GetClassName(ch,cc,256); GetWindowText(ch,tt,256); if(tt.Length>0||cc.ToString().Contains("Button")){ r.Add("   CH " + cc + " | " + tt + " | vis=" + IsWindowVisible(ch)); } return true; }, IntPtr.Zero);
  } return true; }, IntPtr.Zero);
  return r;
 }
}
"@
$p = Get-Process POWERPNT -ErrorAction SilentlyContinue | Select -First 1
if (-not $p) { 'no powerpoint'; exit }
"Dump pid=" + $p.Id
[DW]::Dump([uint32]$p.Id)
