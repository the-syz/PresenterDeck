p = r'E:\HuaweiMoveData\Users\沈\Documents\deepseek-harness\default-workspace\presenterdeck\native\agent.ps1'
s = open(p, encoding='utf-8').read()
start = s.index('function Get-ComApp {')
end = s.index('function Close-Pres {')
new = r'''function Test-ComReady($a) {
    if ($a -eq $null) { return $false }
    try {
        $n = $a.Presentations.Count
        if ($n -ge 0) { return $true }
    } catch {}
    return $false
}

function Get-ComApp {
    if ($Script:State.com -ne $null) { return $Script:State.com }
    $errs = @()
    $progMap = @(
        @{ id = 'PowerPoint.Application'; proc = @('POWERPNT') },
        @{ id = 'Kwpp.Application'; proc = @('wps', 'wpp', 'wpsppt') }
    )
    # Office cold start can take a long time (add-ins); retry instead of failing fast.
    $deadline = (Get-Date).AddSeconds(90)
    while ((Get-Date) -lt $deadline) {
        foreach ($entry in $progMap) {
            $progId = $entry.id
            # Only attach when a live process exists, otherwise the ROT entry can be
            # a dead proxy whose .Presentations is $null.
            $live = $false
            foreach ($pn in $entry.proc) {
                if (@(Get-Process -Name $pn -ErrorAction SilentlyContinue).Count -gt 0) { $live = $true }
            }
            if ($live) {
                try {
                    $a = [System.Runtime.InteropServices.Marshal]::GetActiveObject($progId)
                    if (Test-ComReady $a) {
                        $Script:State.com = $a
                        $Script:State.kind = if ($progId -like 'Kwpp*') { 'wps' } else { 'powerpoint' }
                        try { $a.Visible = -1 } catch {}
                        return $a
                    }
                    try { [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($a) } catch {}
                } catch {}
            }
            try {
                $a = New-Object -ComObject $progId
                if (Test-ComReady $a) {
                    $Script:State.com = $a
                    $Script:State.kind = if ($progId -like 'Kwpp*') { 'wps' } else { 'powerpoint' }
                    try { $a.Visible = -1 } catch {}
                    return $a
                }
                $errs += ($progId + ': created but not ready')
                try { [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($a) } catch {}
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
print('ok', len(s))
