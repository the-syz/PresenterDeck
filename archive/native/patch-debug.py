p = r'E:\HuaweiMoveData\Users\沈\Documents\deepseek-harness\default-workspace\presenterdeck\native\agent.ps1'
s = open(p, encoding='utf-8').read()

old_try = '''function Try-Attach-Com {
    foreach ($spec in (Get-PptSpec)) {
        $live = 0
        foreach ($pn in $spec.procs) { $live += @(Get-Process -Name $pn -ErrorAction SilentlyContinue).Count }
        if ($live -le 0) { continue }'''
new_try = '''function Try-Attach-Com {
    $anyLive = 0
    foreach ($spec0 in (Get-PptSpec)) {
        foreach ($pn0 in $spec0.procs) { $anyLive += @(Get-Process -Name $pn0 -ErrorAction SilentlyContinue).Count }
    }
    if ($anyLive -le 0) { [Console]::Error.WriteLine("PDDBG attach: no live engine process"); return $null }
    foreach ($spec in (Get-PptSpec)) {
        $live = 0
        foreach ($pn in $spec.procs) { $live += @(Get-Process -Name $pn -ErrorAction SilentlyContinue).Count }
        if ($live -le 0) { continue }'''
assert old_try in s
s = s.replace(old_try, new_try)

old_attach = '''            $a = [System.Runtime.InteropServices.Marshal]::GetActiveObject($spec.id)
            if (Test-ComReady $a) {'''
new_attach = '''            [Console]::Error.WriteLine("PDDBG attach: trying " + $spec.id + " live=" + $live)
            $a = [System.Runtime.InteropServices.Marshal]::GetActiveObject($spec.id)
            $rdy = Test-ComReady $a
            [Console]::Error.WriteLine("PDDBG attach: got object ready=" + $rdy)
            if ($rdy) {'''
assert old_attach in s
s = s.replace(old_attach, new_attach)

old_ensure = '''    [Console]::Error.WriteLine("PDDBG no live instance, launching presentation app")
    [void](Start-PptProcess $path)
    $deadline = (Get-Date).AddSeconds(75)
    while ((Get-Date) -lt $deadline) {
        Start-Sleep -Milliseconds 1500
        $app = Try-Attach-Com
        if ($app -ne $null) { return $app }
    }'''
new_ensure = '''    [Console]::Error.WriteLine("PDDBG no live instance, launching presentation app")
    $started = Start-PptProcess $path
    [Console]::Error.WriteLine("PDDBG launched=" + $started)
    $deadline = (Get-Date).AddSeconds(75)
    $tick = 0
    while ((Get-Date) -lt $deadline) {
        Start-Sleep -Milliseconds 1500
        $tick++
        $app = Try-Attach-Com
        if ($app -ne $null) { [Console]::Error.WriteLine("PDDBG attached after tick " + $tick); return $app }
        if (($tick % 5) -eq 0) {
            $liveNow = @(Get-Process -Name 'POWERPNT' -ErrorAction SilentlyContinue).Count
            [Console]::Error.WriteLine("PDDBG tick=" + $tick + " powerpnt=" + $liveNow)
        }
    }
    [Console]::Error.WriteLine("PDDBG attach timed out after 75s")'''
assert old_ensure in s
s = s.replace(old_ensure, new_ensure)

open(p, 'w', encoding='utf-8').write(s)
print('instrumented')
