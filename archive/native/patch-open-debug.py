import re
p = r'E:\HuaweiMoveData\Users\沈\Documents\deepseek-harness\default-workspace\presenterdeck\native\agent.ps1'
s = open(p, encoding='utf-8').read()

old = '''    $app = Get-ComApp
    Close-Pres
    $pres = $app.Presentations.Open($path, $true, $false, $true)
'''
new = '''    $app = Get-ComApp
    try { [Console]::Error.WriteLine("PDDBG appNull=" + ($app -eq $null) + " kind=" + $Script:State.kind) } catch {}
    Close-Pres
    try {
        $pres = $app.Presentations.Open($path, $true, $false, $true)
    } catch {
        $hint = "open failed: " + $_.Exception.Message
        try { $hint += " | appNull=" + ($app -eq $null) + " presNull=" + ($app.Presentations -eq $null) } catch { $hint += " | presProbe failed" }
        throw $hint
    }
'''
assert old in s
s = s.replace(old, new, 1)
open(p, 'w', encoding='utf-8').write(s)
print('ok')
