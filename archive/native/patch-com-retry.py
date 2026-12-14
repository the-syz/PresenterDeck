import re
p = r'E:\HuaweiMoveData\Users\沈\Documents\deepseek-harness\default-workspace\presenterdeck\native\agent.ps1'
s = open(p, encoding='utf-8').read()
start = s.index('function Get-ComApp {')
end = s.index('function Close-Pres {')
new = '''function Get-ComApp {
    if ($Script:State.com -ne $null) { return $Script:State.com }
    $errs = @()
    # Office cold start can take a long time (add-ins); retry instead of failing fast.
    $deadline = (Get-Date).AddSeconds(90)
    while ((Get-Date) -lt $deadline) {
        foreach ($progId in @('PowerPoint.Application', 'Kwpp.Application')) {
            try {
                $a = [System.Runtime.InteropServices.Marshal]::GetActiveObject($progId)
                if ($a -ne $null) {
                    $Script:State.com = $a
                    $Script:State.kind = if ($progId -like 'Kwpp*') { 'wps' } else { 'powerpoint' }
                    try { $a.Visible = -1 } catch {}
                    return $a
                }
            } catch {}
            try {
                $a = New-Object -ComObject $progId
                $Script:State.com = $a
                $Script:State.kind = if ($progId -like 'Kwpp*') { 'wps' } else { 'powerpoint' }
                try { $a.Visible = -1 } catch {}
                return $a
            } catch {
                $errs += ($progId + ': ' + $_.Exception.Message)
            }
        }
        Start-Sleep -Milliseconds 2500
    }
    $tail = ($errs | Select-Object -Last 4) -join ' | '
    throw ("no presentation engine: " + $tail)
}

'''
s = s[:start] + new + s[end:]
open(p, 'w', encoding='utf-8').write(s)
print('patched', len(s))
