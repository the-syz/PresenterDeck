p = r'E:\HuaweiMoveData\Users\沈\Documents\deepseek-harness\default-workspace\presenterdeck\native\agent.ps1'
s = open(p, encoding='utf-8').read()

start = s.index('function Cmd-Open($p) {')
end = s.index('function Cmd-Play(')
tail_marker = '    $Script:State.pres = $pres'
tail_start = s.index(tail_marker, start)
tail = s[tail_start:end]

new = r'''function Cmd-Open($p) {
    $path = [string]$p.path
    if (-not (Test-Path -LiteralPath $path)) { throw "file not found: $path" }
    $pres = $null
    $lastErr = $null
    for ($attempt = 1; $attempt -le 5; $attempt++) {
        $app = Get-ComApp
        $presNull = $true
        try { $presNull = ($app.Presentations -eq $null) } catch {}
        [Console]::Error.WriteLine("PDDBG open attempt=" + $attempt + " appNull=" + ($app -eq $null) + " presNull=" + $presNull + " kind=" + $Script:State.kind)
        if (-not $presNull) {
            try {
                Close-Pres
                $pres = $app.Presentations.Open($path, $true, $false, $true)
                break
            } catch {
                $lastErr = $_.Exception.Message
                [Console]::Error.WriteLine("PDDBG open failed attempt=" + $attempt + ": " + $lastErr)
            }
        } else {
            $lastErr = "Presentations is null"
        }
        # Reset the cached COM app and wait for PowerPoint to finish starting.
        try { $Script:State.com.Quit() } catch {}
        $Script:State.com = $null
        Start-Sleep -Milliseconds ([int](1200 * $attempt))
    }
    if ($pres -eq $null) { throw ("open failed after retries: " + $lastErr) }
'''

s = s[:start] + new + tail + s[end:]
open(p, 'w', encoding='utf-8').write(s)
print('ok', len(s))
