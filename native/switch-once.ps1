param([string]$RequestFile = '', [string]$OutFile = '')
$ErrorActionPreference = 'Stop'
function J($o) { $o | ConvertTo-Json -Compress -Depth 8 }
try {
  $req = Get-Content -LiteralPath $RequestFile -Raw -Encoding UTF8 | ConvertFrom-Json
} catch {
  if ($OutFile) { Set-Content -LiteralPath $OutFile -Value (J @{ ok = $false; error = 'bad request: ' + $_.Exception.Message }) -Encoding UTF8 }
  exit 1
}
$mode = [string]$req.mode
$out = if ($OutFile) { $OutFile } else { [string]$req.out }

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class PDSW {
  [DllImport("user32.dll", SetLastError=true)] public static extern int SetDisplayConfig(uint pc, IntPtr paths, uint mc, IntPtr modes, uint flags);
}
"@
Add-Type -AssemblyName System.Windows.Forms -ErrorAction SilentlyContinue

function ScreenCount { try { return @([System.Windows.Forms.Screen]::AllScreens).Count } catch { return 0 } }

$topo = 0
switch ($mode) {
  'internal' { $topo = 0x1 }
  'clone'    { $topo = 0x2 }
  'extend'   { $topo = 0x4 }
  'external' { $topo = 0x8 }
  default {
    if ($out) { Set-Content -LiteralPath $out -Value (J @{ ok = $false; error = "unknown mode $mode" }) -Encoding UTF8 }
    exit 1
  }
}
$attempts = @()
foreach ($f in @(@{ n = 'topology+supplied'; v = ($topo -bor 0x10 -bor 0x80) },
                 @{ n = 'topology';          v = ($topo -bor 0x80) },
                 @{ n = 'topology+allow';    v = ($topo -bor 0x20 -bor 0x80) })) {
  $rc = -1
  try { $rc = [PDSW]::SetDisplayConfig(0, [IntPtr]::Zero, 0, [IntPtr]::Zero, [uint32]$f.v) } catch { $rc = -1 }
  $attempts += @{ via = $f.n; rc = $rc }
  if ($rc -eq 0) {
    $deadline = (Get-Date).AddMilliseconds(1200)
    do {
      if ($mode -eq 'extend' -and (ScreenCount) -ge 2) { break }
      if ($mode -ne 'extend' -and (ScreenCount) -le 1) { break }
      Start-Sleep -Milliseconds 150
    } while ((Get-Date) -lt $deadline)
    $okNow = if ($mode -eq 'extend') { (ScreenCount) -ge 2 } else { (ScreenCount) -le 1 }
    if ($okNow) {
      Set-Content -LiteralPath $out -Value (J @{ ok = $true; via = $f.n; rc = $rc; screens = (ScreenCount); attempts = $attempts }) -Encoding UTF8
      exit 0
    }
  }
}
$ctrl = if ($mode -eq 'extend') { '/extend' } elseif ($mode -eq 'clone') { '/clone' } elseif ($mode -eq 'internal') { '/internal' } else { '/external' }
try { Start-Process -FilePath "$env:SystemRoot\System32\DisplaySwitch.exe" -ArgumentList $ctrl -Wait -WindowStyle Hidden } catch { }
$deadline = (Get-Date).AddMilliseconds(1500)
do {
  if ($mode -eq 'extend' -and (ScreenCount) -ge 2) { break }
  if ($mode -ne 'extend' -and (ScreenCount) -le 1) { break }
  Start-Sleep -Milliseconds 150
} while ((Get-Date) -lt $deadline)
$ok = if ($mode -eq 'extend') { (ScreenCount) -ge 2 } else { (ScreenCount) -le 1 }
Set-Content -LiteralPath $out -Value (J @{ ok = $ok; via = 'displayswitch.exe'; rc = 0; screens = (ScreenCount); attempts = $attempts }) -Encoding UTF8
if ($ok) { exit 0 } else { exit 2 }
