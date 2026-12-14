$ErrorActionPreference = 'Continue'
Add-Type -AssemblyName System.Windows.Forms
$out = 'E:\HuaweiMoveData\Users\沈\Documents\deepseek-harness\default-workspace\presenterdeck\native\ds-clone-out.txt'
$lines = New-Object System.Collections.Generic.List[string]
function Snap($t) { $s = [System.Windows.Forms.Screen]::AllScreens; $lines.Add(("{0} screens={1}" -f $t, $s.Count)) }

Snap 'start'
# 1) 直接 CreateProcess 启动 DisplaySwitch
$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = 'C:\Windows\System32\DisplaySwitch.exe'
$psi.Arguments = '/clone'
$psi.UseShellExecute = $false
$psi.ErrorDialog = $false
$p = [System.Diagnostics.Process]::Start($psi)
$ex = $p.WaitForExit(5000)
$lines.Add(("direct exited={0} code={1}" -f $ex, $(if ($ex) { $p.ExitCode } else { -1 })))
Start-Sleep -Seconds 3
Snap 'after-direct'

# 2) 通过 explorer 外壳启动（在交互桌面执行）
$lines.Add('shell start rc=' + (Start-Process -FilePath 'explorer.exe' -ArgumentList 'C:\Windows\System32\DisplaySwitch.exe /clone' -PassThru).Id)
Start-Sleep -Seconds 5
Snap 'after-shell'

# 3) 无论结果，恢复扩展
$psi2 = New-Object System.Diagnostics.ProcessStartInfo
$psi2.FileName = 'C:\Windows\System32\DisplaySwitch.exe'
$psi2.Arguments = '/extend'
$psi2.UseShellExecute = $false
$psi2.ErrorDialog = $false
$p2 = [System.Diagnostics.Process]::Start($psi2)
$ex2 = $p2.WaitForExit(5000)
$lines.Add(("restore exited={0} code={1}" -f $ex2, $(if ($ex2) { $p2.ExitCode } else { -1 })))
Start-Sleep -Seconds 3
Snap 'final'

Set-Content -LiteralPath $out -Value ($lines -join "`r`n") -Encoding utf8
