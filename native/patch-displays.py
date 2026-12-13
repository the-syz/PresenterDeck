p = r'E:\HuaweiMoveData\Users\沈\Documents\deepseek-harness\default-workspace\presenterdeck\native\agent.ps1'
s = open(p, encoding='utf-8').read()
if 'function Cmd-Displays' not in s:
    func = r'''function Cmd-Displays($p) {
    $screens = @()
    foreach ($s in [System.Windows.Forms.Screen]::AllScreens) {
        $screens += @{
            device = [string]$s.DeviceName
            primary = [bool]$s.Primary
            x = [int]$s.Bounds.X
            y = [int]$s.Bounds.Y
            width = [int]$s.Bounds.Width
            height = [int]$s.Bounds.Height
            scale = 1
        }
    }
    $monitors = 0
    try {
        $mons = @(Get-CimInstance -Namespace root\wmi -ClassName WmiMonitorID -ErrorAction Stop | Where-Object { $_.Active -eq $true })
        $monitors = $mons.Count
    } catch { $monitors = 0 }
    if ($monitors -le 0) {
        try { $monitors = [PD]::CountActiveMonitors() } catch { $monitors = 0 }
    }
    if ($monitors -le 0) { $monitors = @($screens).Count }
    $primary = -1
    for ($i = 0; $i -lt @($screens).Count; $i++) {
        if ($screens[$i].primary) { $primary = $i; break }
    }
    $count = @($screens).Count
    return @{
        monitorCount = $monitors
        screenCount = $count
        mirrored = ($monitors -gt $count)
        primary = $primary
        screens = $screens
    }
}

'''
    marker = 'function Cmd-Open($p) {'
    idx = s.index(marker)
    s = s[:idx] + func + s[idx:]
    open(p, 'w', encoding='utf-8').write(s)
    print('inserted')
else:
    print('already present')
