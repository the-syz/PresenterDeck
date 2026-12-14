$ErrorActionPreference = 'Continue'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class CCD4 {
  [DllImport("user32.dll")] public static extern int SetDisplayConfig(uint pc, IntPtr paths, uint mc, IntPtr modes, uint flags);
}
'@
Add-Type -AssemblyName System.Windows.Forms

function Count() { return [System.Windows.Forms.Screen]::AllScreens.Count }

function TryCCD([string]$name, [uint32]$flags, [int]$want) {
  $before = Count
  $rc = [CCD4]::SetDisplayConfig(0, [IntPtr]::Zero, 0, [IntPtr]::Zero, $flags)
  $deadline = (Get-Date).AddSeconds(6)
  $now = Count
  while ((Get-Date) -lt $deadline -and $now -ne $want) { Start-Sleep -Milliseconds 300; $now = Count }
  return ("{0} flags=0x{1:X2} rc={2} before={3} after={4} want={5} ok={6}" -f $name, $flags, $rc, $before, $now, $want, ($now -eq $want))
}

function TryDS([string]$flag, [int]$want) {
  $before = Count
  $exe = 'C:\Windows\System32\DisplaySwitch.exe'
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $exe; $psi.Arguments = $flag; $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true; $psi.ErrorDialog = $false
  $p = [System.Diagnostics.Process]::Start($psi)
  $exited = $p.WaitForExit(5000)
  $code = if ($exited) { $p.ExitCode } else { -999 }
  $deadline = (Get-Date).AddSeconds(6); $now = Count
  while ((Get-Date) -lt $deadline -and $now -ne $want) { Start-Sleep -Milliseconds 300; $now = Count }
  return ("DisplaySwitch {0} exited={1} code={2} before={3} after={4} want={5} ok={6}" -f $flag, $exited, $code, $before, $now, $want, ($now -eq $want))
}

Write-Output ('start screens=' + (Count))
Write-Output (TryCCD 'clone-topology-apply' (0x2 -bor 0x80) 1)
Write-Output (TryCCD 'clone-supplied' (0x10 -bor 0x2 -bor 0x80) 1)
if ((Count) -ne 1) { Write-Output (TryDS '/clone' 1) }
Write-Output (TryCCD 'extend-topology-apply' (0x4 -bor 0x80) 2)
Write-Output (TryCCD 'extend-supplied' (0x10 -bor 0x4 -bor 0x80) 2)
if ((Count) -ne 2) { Write-Output (TryDS '/extend' 2) }
Write-Output ('final screens=' + (Count))
