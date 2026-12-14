Write-Output "== whoami =="
& C:\Windows\System32\whoami.exe
Write-Output "== integrity =="
& C:\Windows\System32\whoami.exe /groups | Select-String -Pattern 'Mandatory Label'
Write-Output "== some privs =="
& C:\Windows\System32\whoami.exe /priv | Select-String -Pattern 'SeChangeNotifyPrivilege|SeDebugPrivilege|SeImpersonatePrivilege'
Write-Output "== mkdir test =="
$p = "C:\Users\沈\AppData\Roaming\Electron\GPUPersistentCache"
try { New-Item -ItemType Directory -Path $p -Force | Out-Null; "mkdir ok" } catch { "mkdir fail: " + $_.Exception.Message }
Write-Output "== job info =="
Add-Type -Namespace K -Name J -MemberDefinition '[DllImport("kernel32.dll")] public static extern bool IsProcessInJob(IntPtr h, IntPtr j, out bool r); [DllImport("kernel32.dll")] public static extern IntPtr GetCurrentProcess();'
$r = $false
[K.J]::IsProcessInJob([K.J]::GetCurrentProcess(), [IntPtr]::Zero, [ref]$r) | Out-Null
Write-Output ("in_job=" + $r)
