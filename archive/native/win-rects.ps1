Add-Type @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public class W2 {
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc f, IntPtr l);
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  public struct RECT { public int L, T, R, B; }
}
'@
$rows = New-Object System.Collections.Generic.List[string]
$cb = [W2+EnumProc]{
  param($h, $l)
  if ([W2]::IsWindowVisible($h)) {
    $sb = New-Object System.Text.StringBuilder 256
    [void][W2]::GetWindowText($h, $sb, 256)
    $t = $sb.ToString()
    $cb2 = New-Object System.Text.StringBuilder 256
    [void][W2]::GetClassName($h, $cb2, 256)
    $cls = $cb2.ToString()
    if ($cls -eq 'Chrome_WidgetWin_1') {
      $procId = 0
      [void][W2]::GetWindowThreadProcessId($h, [ref]$procId)
      $r = New-Object W2+RECT
      [void][W2]::GetWindowRect($h, [ref]$r)
      $rows.Add(('{0} | pid={1} | {2},{3} {4}x{5}' -f $t, $procId, $r.L, $r.T, ($r.R - $r.L), ($r.B - $r.T)))
    }
  }
  return $true
}
[void][W2]::EnumWindows($cb, [IntPtr]::Zero)
$rows | Sort-Object | ForEach-Object { $_ }
