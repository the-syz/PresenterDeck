p = r'E:\HuaweiMoveData\Users\沈\Documents\deepseek-harness\default-workspace\presenterdeck\native\agent.ps1'
s = open(p, encoding='utf-8').read()

block = r'''function Get-Notes($pres) {
    $out = @()
    try {
        $count = [int]$pres.Slides.Count
        for ($i = 1; $i -le $count; $i++) {
            $t = ''
            try {
                $slide = $pres.Slides.Item($i)
                $t = [string]$slide.NotesPage.Shapes.Placeholders.Item(2).TextFrame.TextRange.Text
            } catch { $t = '' }
            $out += $t.Trim()
        }
    } catch {}
    return ,$out
}

function Close-Pres {
    $pres = $Script:State.pres
    if ($pres -ne $null) {
        try { if ($Script:State.running) { $pres.SlideShowWindow.View.Exit() } } catch {}
        try { $pres.Close() } catch {}
    }
    $Script:State.pres = $null
    $Script:State.running = $false
    $Script:State.slideCount = 0
    $Script:State.notes = @()
    $Script:State.path = ''
}

function Cmd-Ping($p) {
    return @{ ok = $true; agent = 'presenterdeck'; version = 1 }
}

function Cmd-Topology([string]$mode) {
    $map = @{ extend = '/extend'; clone = '/clone'; internal = '/internal'; external = '/external' }
    $flag = $map[[string]$mode]
    if (-not $flag) { throw "unknown topology mode: $mode" }
    Run-DisplaySwitch $flag
    $d = Cmd-Displays
    return @{ requested = $mode; monitorCount = $d.monitorCount; screenCount = $d.screenCount; mirrored = $d.mirrored }
}

'''
if 'function Get-Notes' not in s:
    marker = 'function Cmd-Open($p) {'
    idx = s.index(marker)
    s = s[:idx] + block + s[idx:]
    open(p, 'w', encoding='utf-8').write(s)
    print('restored')
else:
    print('already')
