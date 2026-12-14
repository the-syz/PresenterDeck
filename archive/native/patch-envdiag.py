p = r'E:\HuaweiMoveData\Users\沈\Documents\deepseek-harness\default-workspace\presenterdeck\native\agent.ps1'
s = open(p, encoding='utf-8').read()
anchor = '        [Console]::Error.WriteLine("PDDBG open attempt=" + $attempt + " appNull=" + ($app -eq $null) + " presNull=" + $presNull + " kind=" + $Script:State.kind)'
assert anchor in s
extra = '''        if ($attempt -eq 1) {
            try {
                $pi = [System.Diagnostics.Process]::GetCurrentProcess()
                $pids = @(Get-Process -Name POWERPNT -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
                $thisUser = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
                [Console]::Error.WriteLine("PDDBG env session=" + $pi.SessionId + " interactive=" + [Environment]::UserInteractive +
                    " user=" + $thisUser + " pptPids=" + ($pids -join ',') +
                    " electron_node=" + [string]$env:ELECTRON_RUN_AS_NODE +
                    " temp=" + [string]$env:TEMP + " home=" + [string]$env:USERPROFILE)
            } catch { [Console]::Error.WriteLine("PDDBG env failed: " + $_.Exception.Message) }
        }
'''
s = s.replace(anchor, extra + anchor, 1)
open(p, 'w', encoding='utf-8').write(s)
print('ok')
