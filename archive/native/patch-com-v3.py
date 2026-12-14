p = r'E:\HuaweiMoveData\Users\沈\Documents\deepseek-harness\default-workspace\presenterdeck\native\agent.ps1'
s = open(p, encoding='utf-8').read()

start = s.index('function Test-ComReady')
end = s.index('function Cmd-Play(')

# keep the tail of Cmd-Open (state bookkeeping + return)
tail_marker = '    $Script:State.pres = $pres'
tail_start = s.index(tail_marker, s.index('function Cmd-Open'))
tail = s[tail_start:end]

new = r'''function Test-ComReady($a) {
    if ($a -eq $null) { return $false }
    try {
        $n = $a.Presentations.Count
        if ($n -ge 0) { return $true }
    } catch {}
    return $false
}

function Get-PptSpec {
    return @(
        @{ id = 'PowerPoint.Application'; procs = @('POWERPNT'); exe = 'POWERPNT.EXE'; kind = 'powerpoint' },
        @{ id = 'Kwpp.Application'; procs = @('wpp', 'wps', 'wpsppt'); exe = 'wpp.exe'; kind = 'wps' }
    )
}

function Find-PptExe([string]$name) {
    $candidates = @()
    if ($name -like 'POWERPNT*') {
        $candidates += 'C:\Program Files\Microsoft Office\Root\Office16\POWERPNT.EXE'
        $candidates += 'C:\Program Files (x86)\Microsoft Office\Root\Office16\POWERPNT.EXE'
    } else {
        $candidates += 'C:\Program Files (x86)\Kingsoft\WPS Office\ksolaunch.exe'
        $candidates += 'C:\Program Files\Kingsoft\WPS Office\ksolaunch.exe'
    }
    foreach ($c in $candidates) { if (Test-Path -LiteralPath $c) { return $c } }
    return $name
}

function Try-Attach-Com {
    foreach ($spec in (Get-PptSpec)) {
        $live = 0
        foreach ($pn in $spec.procs) { $live += @(Get-Process -Name $pn -ErrorAction SilentlyContinue).Count }
        if ($live -le 0) { continue }
        try {
            $a = [System.Runtime.InteropServices.Marshal]::GetActiveObject($spec.id)
            if (Test-ComReady $a) {
                $Script:State.com = $a
                $Script:State.kind = $spec.kind
                try { $a.Visible = -1 } catch {}
                return $a
            }
            try { [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($a) } catch {}
        } catch {}
    }
    return $null
}

function Find-OpenPresentation($app, [string]$path) {
    $want = [System.IO.Path]::GetFullPath($path).ToLowerInvariant()
    try {
        foreach ($pr in $app.Presentations) {
            try {
                if ([string]$pr.FullName -ne '' -and ([System.IO.Path]::GetFullPath([string]$pr.FullName)).ToLowerInvariant() -eq $want) { return $pr }
            } catch {}
        }
    } catch {}
    return $null
}

function Start-PptProcess([string]$path) {
    $spec = (Get-PptSpec)[0]
    $exe = Find-PptExe 'POWERPNT.EXE'
    $args = @()
    if ($path) { $args += ('"' + $path + '"') }
    try {
        Start-Process -FilePath $exe -ArgumentList $args -ErrorAction Stop | Out-Null
        return $true
    } catch {
        [Console]::Error.WriteLine("PDDBG Start-PptProcess failed: " + $_.Exception.Message)
        return $false
    }
}

function Ensure-ComApp([string]$path) {
    if (Test-ComReady $Script:State.com) { return $Script:State.com }
    $app = Try-Attach-Com
    if ($app -ne $null) { return $app }

    # No usable automation server: start the application visibly and attach.
    [Console]::Error.WriteLine("PDDBG no live instance, launching presentation app")
    [void](Start-PptProcess $path)
    $deadline = (Get-Date).AddSeconds(75)
    while ((Get-Date) -lt $deadline) {
        Start-Sleep -Milliseconds 1500
        $app = Try-Attach-Com
        if ($app -ne $null) { return $app }
    }

    # Last resort: plain DCOM activation.
    foreach ($spec in (Get-PptSpec)) {
        try {
            $a = New-Object -ComObject $spec.id
            if (Test-ComReady $a) {
                $Script:State.com = $a
                $Script:State.kind = $spec.kind
                try { $a.Visible = -1 } catch {}
                return $a
            }
        } catch {}
    }
    throw "no presentation engine available (PowerPoint/WPS could not be started)"
}

function Cmd-Open($p) {
    $path = [string]$p.path
    if (-not (Test-Path -LiteralPath $path)) { throw "file not found: $path" }
    $app = Ensure-ComApp $path
    $pres = $null
    $deadline = (Get-Date).AddSeconds(60)
    while ((Get-Date) -lt $deadline -and $pres -eq $null) {
        $pres = Find-OpenPresentation $app $path
        if ($pres -eq $null) {
            $idle = $true
            try { if (@($app.Presentations).Count -gt 0) { $idle = $false } } catch { $idle = $false }
            if ($idle) {
                try {
                    $pres = $app.Presentations.Open($path, $true, $false, $false)
                } catch {
                    [Console]::Error.WriteLine("PDDBG open retry: " + $_.Exception.Message)
                }
            }
            if ($pres -eq $null) { Start-Sleep -Milliseconds 1500 }
        }
    }
    if ($pres -eq $null) { throw ("could not open presentation: " + $path) }
    if ($Script:State.pres -ne $null -and $Script:State.pres -ne $pres) { Close-Pres }
'''
new = new + tail
s = s[:start] + new + s[end:]
open(p, 'w', encoding='utf-8').write(s)
print('ok', len(s))
