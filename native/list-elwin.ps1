Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public class WU {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  public struct RECT { public int L, T, R, B; }
}
"@
$procs = @{}
Get-Process electron -ErrorAction SilentlyContinue | ForEach-Object { $procs[[uint32]$_.Id] = $true }
$rows = New-Object System.Collections.ArrayList
$cb = [WU+EnumProc]{
  param($h, $l)
  $pid2 = 0
  [WU]::GetWindowThreadProcessId($h, [ref]$pid2) | Out-Null
  if ($procs.ContainsKey([uint32]$pid2)) {
    $r = New-Object WU+RECT
    [WU]::GetWindowRect($h, [ref]$r) | Out-Null
    $t = New-Object System.Text.StringBuilder 256
    [WU]::GetWindowText($h, $t, 256) | Out-Null
    $c = New-Object System.Text.StringBuilder 256
    [WU]::GetClassName($h, $c, 256) | Out-Null
    $vis = [WU]::IsWindowVisible($h)
    $null = $rows.Add([pscustomobject]@{
      pid = $pid2; vis = $vis; x = $r.L; y = $r.T; w = ($r.R - $r.L); h = ($r.B - $r.T);
      cls = $c.ToString(); title = $t.ToString()
    })
  }
  return $true
}
[WU]::EnumWindows($cb, [IntPtr]::Zero) | Out-Null
$rows | Sort-Object pid, x | Format-Table -AutoSize | Out-String -Width 200
