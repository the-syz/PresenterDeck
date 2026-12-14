param(
  [Parameter(Mandatory = $true)][long]$Hwnd,
  [string]$Keys = ' ',
  [int]$Times = 1
)
$ErrorActionPreference = 'Continue'
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class FW {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a, uint b, bool f);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, IntPtr pid);
}
"@
$h = [IntPtr]::new($Hwnd)
[FW]::ShowWindow($h, 9) | Out-Null
[FW]::BringWindowToTop($h) | Out-Null
$fgThread = [FW]::GetWindowThreadProcessId([FW]::GetForegroundWindow(), [IntPtr]::Zero)
$myThread = [FW]::GetCurrentThreadId()
[FW]::AttachThreadInput($myThread, $fgThread, $true) | Out-Null
[FW]::SetForegroundWindow($h) | Out-Null
Start-Sleep -Milliseconds 500
[FW]::AttachThreadInput($myThread, $fgThread, $false) | Out-Null
$fg = [FW]::GetForegroundWindow()
Write-Output ("hwnd=" + $h + " foreground=" + ($fg -eq $h))
for ($i = 0; $i -lt $Times; $i++) {
  [System.Windows.Forms.SendKeys]::SendWait($Keys)
  Start-Sleep -Milliseconds 900
}
Write-Output 'keys-sent'
