# Lightweight desktop services for HTML/PDF. No Office activation or environment repair.
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = New-Object System.Text.UTF8Encoding($false)
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
Add-Type -AssemblyName System.Windows.Forms
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class DisplayState {
  [DllImport("user32.dll")] public static extern int GetDisplayConfigBufferSizes(uint flags, out uint paths, out uint modes);
  [DllImport("user32.dll")] public static extern int QueryDisplayConfig(uint flags, ref uint paths, IntPtr pathInfo, ref uint modes, IntPtr modeInfo, out uint topology);
  public static string Topology() {
    for (int attempt = 0; attempt < 3; attempt++) {
      uint paths, modes, topology;
      int rc = GetDisplayConfigBufferSizes(4, out paths, out modes);
      if (rc != 0) throw new System.ComponentModel.Win32Exception(rc);
      IntPtr p = Marshal.AllocHGlobal(checked((int)paths * 72));
      IntPtr m = Marshal.AllocHGlobal(checked((int)modes * 64));
      try {
        rc = QueryDisplayConfig(4, ref paths, p, ref modes, m, out topology);
        if (rc == 122) continue;
        if (rc != 0) throw new System.ComponentModel.Win32Exception(rc);
        switch (topology) { case 1: return "internal"; case 2: return "clone"; case 4: return "extend"; case 8: return "external"; default: return null; }
      } finally { Marshal.FreeHGlobal(p); Marshal.FreeHGlobal(m); }
    }
    throw new Exception("Display topology changed during query");
  }
}
'@
function Read-DisplayState {
  $screens = @([System.Windows.Forms.Screen]::AllScreens | ForEach-Object {
    @{ device=$_.DeviceName; primary=$_.Primary; x=$_.Bounds.X; y=$_.Bounds.Y; width=$_.Bounds.Width; height=$_.Bounds.Height }
  })
  $connected = $screens.Count
  try { $connected = [Math]::Max($connected, @(Get-CimInstance -Namespace root/wmi -ClassName WmiMonitorID -ErrorAction Stop).Count) } catch {}
  $mode = $null
  $queryError = $null
  try { $mode = [DisplayState]::Topology() } catch { $queryError = $_.Exception.Message }
  $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
  try {
    $principal = New-Object Security.Principal.WindowsPrincipal($identity)
    $hostInfo = @{ user=$identity.Name; elevated=$principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator) }
  } finally { $identity.Dispose() }
  @{ screens=$screens; screenCount=$screens.Count; monitorCount=$connected; connectedCount=$connected; mirrored=($mode -eq 'clone'); mode=$mode; activeDevice=($screens | Select-Object -First 1).device; queryError=$queryError; host=$hostInfo }
}
