param([int]$Port = 0, [string]$PortFile = '')
$ErrorActionPreference = 'Stop'
# A stub PATH (scheduled task / CI parent) makes PowerPoint's out-of-process COM
# activation fail with CO_E_SERVER_EXEC_FAILURE; restore the real user PATH.
try {
  if ($env:PATH -notmatch 'Program Files') {
    $mp = [Environment]::GetEnvironmentVariable('PATH','Machine')
    $up = [Environment]::GetEnvironmentVariable('PATH','User')
    $env:PATH = (@($mp, $up) | Where-Object { $_ }) -join ';'
  }
} catch {}

# Add-Type compiles through TEMP; when launched from a SYSTEM-ish context TEMP
# may point at a read-only location. Pick the first directory that really accepts
# a file write.
# Add-Type compiles through TEMP and Office inherits it too, so pick a probe
# directory that is really writable *and* sane for Office (its own user temp is
# what PowerPoint uses when a human starts it).
$projTemp = Join-Path (Split-Path $PSScriptRoot -Parent) '.userdata\temp\agent'
if ($env:PD_TEMP) {
  # explicit override: Office is picky about TEMP (non-ASCII paths hang OLE)
  $env:TEMP = $env:PD_TEMP
  $env:TMP = $env:PD_TEMP
}
$candidates = @()
if ($env:PD_TEMP) { $candidates += $env:PD_TEMP }
if (Test-Path 'D:\') { $candidates += 'D:\pd-temp' }
if ($env:USERPROFILE) { $candidates += (Join-Path $env:USERPROFILE 'PresenterDeck\temp') }
if ($env:SystemDrive) { $candidates += (Join-Path $env:SystemDrive 'ProgramData\PresenterDeck\temp') }
if ($env:TEMP) { $candidates += $env:TEMP }
if ($env:LOCALAPPDATA) { $candidates += (Join-Path $env:LOCALAPPDATA 'Temp') }
$candidates += $projTemp
$chosen = $null
foreach ($cand in $candidates) {
  try {
    if (-not (Test-Path $cand)) { New-Item -ItemType Directory -Force -Path $cand | Out-Null }
    $probe = Join-Path $cand ('pd-probe-' + [guid]::NewGuid().ToString('N') + '.tmp')
    [System.IO.File]::WriteAllText($probe, 'ok')
    Remove-Item -LiteralPath $probe -Force
    $chosen = $cand
    try { [Console]::Error.WriteLine('PDTEMP ok: ' + $cand) } catch {}
    break
  } catch { try { [Console]::Error.WriteLine('PDTEMP fail: ' + $cand + ' :: ' + $_.Exception.Message) } catch {} }
}
# Office/OLE dislikes non-ASCII TEMP; try the 8.3 short form when available.
if ($chosen) {
  try {
    $fso = New-Object -ComObject Scripting.FileSystemObject
    $short = $fso.GetFolder($chosen).ShortPath
    if ($short -and $short -ne $chosen -and ($short -match '^[\x20-\x7E]+$')) {
      $chosen = $short
      try { [Console]::Error.WriteLine('PDTEMP short: ' + $chosen) } catch {}
    }
  } catch {}
  $env:TEMP = $chosen
  $env:TMP = $chosen
}

[Console]::InputEncoding = New-Object System.Text.UTF8Encoding($false)
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$OutputEncoding = [Console]::OutputEncoding

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public class PD {
    public delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
    [DllImport("user32.dll")] public static extern int GetWindowThreadProcessId(IntPtr h, out int pid);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder sb, int n);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder sb, int n);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
    [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr hdc, uint flags);
    [DllImport("user32.dll")] public static extern IntPtr GetDesktopWindow();
    [DllImport("user32.dll")] public static extern IntPtr GetWindowDC(IntPtr h);
    [DllImport("user32.dll")] public static extern int ReleaseDC(IntPtr h, IntPtr dc);
    [DllImport("gdi32.dll")] public static extern bool BitBlt(IntPtr d, int x, int y, int w, int h, IntPtr s, int sx, int sy, int rop);
    [DllImport("user32.dll")] public static extern bool EnumDisplayDevices(string dev, uint i, ref DISPLAY_DEVICE dd, uint flags);
    [DllImport("user32.dll")] public static extern int SetDisplayConfig(uint pc, IntPtr paths, uint mc, IntPtr modes, uint flags);
    [DllImport("kernel32.dll")] public static extern IntPtr GetCurrentProcess();
    [DllImport("kernel32.dll", SetLastError=true)] public static extern bool IsProcessInJob(IntPtr hProc, IntPtr hJob, out bool inJob);
    public static bool InJob() { bool j = false; try { IsProcessInJob(GetCurrentProcess(), IntPtr.Zero, out j); } catch {} return j; }

    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }

    [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
    public struct DISPLAY_DEVICE {
        public int cb;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst=32)] public string DeviceName;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst=128)] public string DeviceString;
        public int StateFlags;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst=128)] public string DeviceID;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst=128)] public string DeviceKey;
    }

    public static string Cls(IntPtr h) { var sb = new StringBuilder(256); GetClassName(h, sb, 256); return sb.ToString(); }
    public static string Title(IntPtr h) { var sb = new StringBuilder(512); GetWindowText(h, sb, 512); return sb.ToString(); }
    public static string RectStr(IntPtr h) { RECT r; if (!GetWindowRect(h, out r)) return "n/a"; return string.Format("{0},{1},{2},{3}", r.Left, r.Top, r.Right - r.Left, r.Bottom - r.Top); }
    public static int[] RectArr(IntPtr h) { RECT r; GetWindowRect(h, out r); return new int[] { r.Left, r.Top, r.Right - r.Left, r.Bottom - r.Top }; }

    public static IntPtr FindByClass(string cls, bool visibleOnly) {
        IntPtr found = IntPtr.Zero;
        EnumWindows(delegate(IntPtr h, IntPtr l) {
            if (Cls(h) != cls) return true;
            if (visibleOnly && !IsWindowVisible(h)) return true;
            found = h; return false;
        }, IntPtr.Zero);
        return found;
    }

    public static IntPtr FindShowForPids(int[] pids) {
        IntPtr found = IntPtr.Zero;
        EnumWindows(delegate(IntPtr h, IntPtr l) {
            if (Cls(h) != "screenClass") return true;
            int p; GetWindowThreadProcessId(h, out p);
            for (int i = 0; i < pids.Length; i++) {
                if (pids[i] == p) { found = h; return false; }
            }
            return true;
        }, IntPtr.Zero);
        return found;
    }

    [System.Runtime.InteropServices.DllImport("user32.dll")]
    public static extern int GetSystemMetrics(int n);

    // SM_CMONITORS (80): number of display monitors on the virtual desktop; 1 while cloning
    public static int IndependentScreens() {
        try { return GetSystemMetrics(80); } catch { return 0; }
    }

    public static int CountActiveMonitors() {
        int count = 0;
        var adapters = new System.Collections.Generic.List<string>();
        uint i = 0;
        while (true) {
            DISPLAY_DEVICE dd = new DISPLAY_DEVICE();
            dd.cb = Marshal.SizeOf(typeof(DISPLAY_DEVICE));
            if (!EnumDisplayDevices(null, i, ref dd, 0)) break;
            bool attached = (dd.StateFlags & 0x1) != 0;
            if (attached) adapters.Add(dd.DeviceName);
            i++;
        }
        foreach (var a in adapters) {
            uint j = 0;
            while (true) {
                DISPLAY_DEVICE md = new DISPLAY_DEVICE();
                md.cb = Marshal.SizeOf(typeof(DISPLAY_DEVICE));
                if (!EnumDisplayDevices(a, j, ref md, 0)) break;
                bool active = (md.StateFlags & 0x1) != 0;
                if (active) count++;
                j++;
            }
        }
        return count;
    }

    public static int SetTopology(uint flags) {
        return SetDisplayConfig(0, IntPtr.Zero, 0, IntPtr.Zero, flags);
    }

    public static string Capture(IntPtr hwnd, string path, int maxW) {
        RECT r; GetWindowRect(hwnd, out r);
        int w = r.Right - r.Left, h = r.Bottom - r.Top;
        if (w <= 0 || h <= 0) return "bad-rect";
        int tw = w, th = h;
        if (maxW > 0 && w > maxW) { th = (int)Math.Round((double)h * maxW / w); tw = maxW; }
        using (var bmp = new System.Drawing.Bitmap(tw, th)) {
            using (var g = System.Drawing.Graphics.FromImage(bmp)) {
                IntPtr hdc = g.GetHdc();
                bool ok = PrintWindow(hwnd, hdc, 2);
                g.ReleaseHdc(hdc);
                if (!ok) {
                    IntPtr desk = GetWindowDC(IntPtr.Zero);
                    using (var g2 = System.Drawing.Graphics.FromImage(bmp)) {
                        IntPtr hdc2 = g2.GetHdc();
                        BitBlt(hdc2, 0, 0, tw, th, desk, r.Left, r.Top, 0x00CC0020);
                        g2.ReleaseHdc(hdc2);
                    }
                    ReleaseDC(IntPtr.Zero, desk);
                }
            }
            bmp.Save(path, System.Drawing.Imaging.ImageFormat.Png);
        }
        return tw + "x" + th;
    }
}
"@

Add-Type -TypeDefinition @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public class PDDiag {
    [DllImport("user32.dll")] public static extern bool EnumDisplayDevices(string dev, uint i, ref DISPLAY_DEVICE dd, uint flags);
    [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
    public struct DISPLAY_DEVICE {
        public int cb;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst=32)] public string DeviceName;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst=128)] public string DeviceString;
        public int StateFlags;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst=128)] public string DeviceID;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst=128)] public string DeviceKey;
    }
    public static string Dump() {
        var sb = new StringBuilder();
        uint i = 0;
        while (true) {
            DISPLAY_DEVICE dd = new DISPLAY_DEVICE();
            dd.cb = Marshal.SizeOf(typeof(DISPLAY_DEVICE));
            if (!EnumDisplayDevices(null, i, ref dd, 0)) break;
            sb.AppendFormat("ADAPTER {0} | {1} | flags=0x{2:X}\n", dd.DeviceName, dd.DeviceString, dd.StateFlags);
            uint j = 0;
            while (true) {
                DISPLAY_DEVICE md = new DISPLAY_DEVICE();
                md.cb = Marshal.SizeOf(typeof(DISPLAY_DEVICE));
                if (!EnumDisplayDevices(dd.DeviceName, j, ref md, 0)) break;
                sb.AppendFormat("  MON {0} | {1} | flags=0x{2:X}\n", md.DeviceName, md.DeviceString, md.StateFlags);
                j++;
            }
            i++;
        }
        return sb.ToString();
    }
}
"@

$Script:State = @{
    com = $null
    kind = ''
    pres = $null
    path = ''
    notes = @()
    slideCount = 0
    slideWidth = 0
    slideHeight = 0
    showPid = 0
}

$script:OutWriter = $null
$script:DbgPath = Join-Path (Split-Path $PSScriptRoot -Parent) 'native\agent-debug.log'
function Write-Dbg($m) {
    try { [System.IO.File]::AppendAllText($script:DbgPath, (([DateTime]::Now.ToString('HH:mm:ss.fff') + ' ' + [string]$m) + "`r`n"), (New-Object System.Text.UTF8Encoding($false))) } catch {}
}

try {
    $par = (Get-CimInstance Win32_Process -Filter ("ProcessId=" + $PID) -ErrorAction SilentlyContinue).ParentProcessId
    Write-Dbg ("PDDBG startup pid=" + $PID + " inJob=" + ([PD]::InJob()) + " parent=" + $par + " temp=" + $env:TEMP)
} catch {}

function Write-Resp($obj) {
    $json = $obj | ConvertTo-Json -Compress -Depth 8
    [Console]::Out.WriteLine($json)
    [Console]::Out.Flush()
}

function Write-Ok($id, $result) { Write-Resp @{ id = $id; ok = $true; result = $result } }
function Write-Err($id, $msg) { Write-Resp @{ id = $id; ok = $false; error = [string]$msg } }

function Get-PptProcess {
    $names = @('POWERPNT', 'wps', 'wpp', 'wpsppt')
    $procs = @()
    foreach ($n in $names) { $procs += @(Get-Process -Name $n -ErrorAction SilentlyContinue) }
    return $procs
}

function Test-ComReady($a) {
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
    return ''
}

function Try-Attach-Com {
    $anyLive = 0
    foreach ($spec0 in (Get-PptSpec)) {
        foreach ($pn0 in $spec0.procs) { $anyLive += @(Get-Process -Name $pn0 -ErrorAction SilentlyContinue).Count }
    }
    if ($anyLive -le 0) {
        # process enumeration can be restricted (sandboxed/restricted token); ROT may still have the object
        Write-Dbg("PDDBG attach: no visible engine process, trying ROT anyway")
    }
    foreach ($spec in (Get-PptSpec)) {
        $live = 0
        foreach ($pn in $spec.procs) { $live += @(Get-Process -Name $pn -ErrorAction SilentlyContinue).Count }
        if ($live -le 0) { continue }
        try {
            Write-Dbg("PDDBG attach: trying " + $spec.id + " live=" + $live)
            $a = [System.Runtime.InteropServices.Marshal]::GetActiveObject($spec.id)
            $rdy = Test-ComReady $a
            Write-Dbg("PDDBG attach: got object ready=" + $rdy)
            if ($rdy) {
                $Script:State.com = $a
                $Script:State.kind = $spec.kind
                try { $a.Visible = -1 } catch {}
                return $a
            }
            try { [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($a) } catch {}
        } catch {
            Write-Dbg ("PDDBG attach error id=" + $spec.id + " : " + $_.Exception.Message + " | " + $_.Exception.GetType().FullName)
        }
    }
    return $null
}

function Find-OpenPresentation($app, [string]$path) {
    $want = [System.IO.Path]::GetFullPath($path).ToLowerInvariant()
    $n = 0
    try { $n = [int]$app.Presentations.Count } catch { return $null }
    for ($i = 1; $i -le $n; $i++) {
        $pr = $null
        try { $pr = $app.Presentations.Item($i) } catch { continue }
        if ($pr -eq $null) { continue }
        try {
            $fn = [string]$pr.FullName
            if ($fn -ne '' -and ([System.IO.Path]::GetFullPath($fn)).ToLowerInvariant() -eq $want) { return $pr }
        } catch {}
    }
    return $null
}

function Get-AsciiTemp {
    # Office is picky about TEMP: non-ASCII or unwritable TEMP makes PowerPoint sit on a
    # "cannot open file" dialog, which turns its automation object into a hollow stub.
    foreach ($c in @('D:\pd-temp', (Join-Path $env:SystemDrive 'pd-temp'), 'C:\pd-temp')) {
        try {
            if (-not (Test-Path -LiteralPath $c)) { New-Item -ItemType Directory -Path $c -Force | Out-Null }
            $probe = Join-Path $c ('pd-' + [guid]::NewGuid().ToString('N') + '.tmp')
            [System.IO.File]::WriteAllText($probe, 'ok')
            Remove-Item -LiteralPath $probe -Force -ErrorAction SilentlyContinue
            return $c
        } catch { Write-Dbg("PDDBG ascii temp not usable: " + $c + " :: " + $_.Exception.Message) }
    }
    return ''
}

function Stop-OwnedShell {
    $pid0 = 0
    try { $pid0 = [int]$Script:State.startedPid } catch { }
    if ($pid0 -le 0) { return 0 }
    $proc = Get-Process -Id $pid0 -ErrorAction SilentlyContinue
    $Script:State.startedPid = 0
    if ($proc -eq $null) { return 0 }
    Write-Dbg("PDDBG cleanup: stopping owned shell pid=" + $pid0)
    try { $proc.Kill(); Start-Sleep -Milliseconds 600; return 1 } catch { return 0 }
}

function Start-PptProcess([string]$path) {
    $exe = Find-PptExe 'POWERPNT.EXE'
    # launch the normal GUI (registers in ROT); /AUTOMATION makes Office skip ROT registration
    $launchArgs = @()
    try {
        $psi = New-Object System.Diagnostics.ProcessStartInfo
        $psi.FileName = $exe
        $psi.Arguments = ($launchArgs + (('"' + $path + '"'))) -join ' '
        $psi.UseShellExecute = $false
        $psi.WorkingDirectory = (Split-Path -Parent $exe)
        $tmp = Get-AsciiTemp
        if ($tmp) {
            $psi.EnvironmentVariables['TEMP'] = $tmp
            $psi.EnvironmentVariables['TMP'] = $tmp
        }
        $proc = [System.Diagnostics.Process]::Start($psi)
        if ($proc) { try { $Script:State.startedPid = [int]$proc.Id } catch { } }
        Write-Dbg("PDDBG Start-PptProcess ok temp=" + $tmp + " pid=" + $Script:State.startedPid)
        return $true
    } catch {
        Write-Dbg("PDDBG Start-PptProcess failed: " + $_.Exception.Message)
        return $false
    }
}

function Start-ComApp {
    for ($t = 1; $t -le 2; $t++) {
        try {
            Write-Dbg("PDDBG dcom attempt " + $t)
            $a = New-Object -ComObject PowerPoint.Application
            if (Test-ComReady $a) {
                try { $a.Visible = -1 } catch {}
                $Script:State.com = $a
                $Script:State.kind = 'powerpoint'
                Write-Dbg("PDDBG dcom ok at attempt " + $t)
                return $a
            }
            Write-Dbg("PDDBG dcom not ready at attempt " + $t)
        } catch {
            Write-Dbg("PDDBG dcom failed " + $t + ": " + $_.Exception.Message)
        }
        Start-Sleep -Milliseconds 2500
    }
    return $null
}

function Ensure-ComApp([string]$path) {
    if (Test-ComReady $Script:State.com) { return $Script:State.com }
    $app = Try-Attach-Com
    if ($app -ne $null) { return $app }

    $app = Start-ComApp
    if ($app -ne $null) { return $app }

    # No usable automation server: start the application visibly and attach.
    Write-Dbg("PDDBG no live instance, launching presentation app")
    $started = Start-PptProcess $path
    Write-Dbg("PDDBG launched=" + $started)
    $deadline = (Get-Date).AddSeconds(50)
    $tick = 0
    while ((Get-Date) -lt $deadline) {
        Start-Sleep -Milliseconds 1500
        $tick++
        $app = Try-Attach-Com
        if ($app -ne $null) { Write-Dbg("PDDBG attached after tick " + $tick); return $app }
        if (($tick % 5) -eq 0) {
            $liveNow = @(Get-Process -Name 'POWERPNT' -ErrorAction SilentlyContinue).Count
            Write-Dbg("PDDBG tick=" + $tick + " powerpnt=" + $liveNow)
        }
    }
    Write-Dbg("PDDBG attach timed out after 50s")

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

function Cmd-Displays($p) {
    # a cold start right after boot can still report the old (cloned) topology, so poll briefly
    for ($try = 0; $try -lt 6; $try++) {
        $r = Read-DisplaysOnce
        $indep = 0
        try { $indep = [PD]::IndependentScreens() } catch { $indep = 0 }
        if ($indep -le 1) { $indep = @($r.screens).Count }
        $r.screenCount = [Math]::Max(@($r.screens).Count, $indep)
        $r.mirrored = ($r.monitorCount -gt $r.screenCount)
        if ($r.screenCount -ge 2 -and $r.monitorCount -ge 2) { return $r }
        if ($try -lt 5) { Start-Sleep -Milliseconds 400 }
    }
    return $r
}

function Read-DisplaysOnce() {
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
    $activeDevice = ''
    if (@($screens).Count -ge 1) { $activeDevice = [string]$screens[0].device }
    $monitors = 0
    $connected = 0
    try {
        $allMons = @(Get-CimInstance -Namespace root\wmi -ClassName WmiMonitorID -ErrorAction Stop)
        $connected = @($allMons).Count
        $mons = @($allMons | Where-Object { $_.Active -eq $true })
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
        activeDevice = $activeDevice
        connectedCount = $connected
        screens = $screens
    }
}

function Get-Notes($pres) {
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


function Restart-Ppt-SafeMode([string]$openPath = '') {
    Write-Dbg("PDDBG safemode: restarting PowerPoint without add-ins")
    foreach ($proc in (Get-PptProcess)) { try { Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue } catch {} }
    Start-Sleep -Milliseconds 1500
    $exe = Find-PptExe 'POWERPNT'
    if (-not $exe -or -not (Test-Path -LiteralPath $exe)) { $exe = 'C:\Program Files\Microsoft Office\Root\Office16\POWERPNT.EXE' }
    if (-not $exe) { throw "PowerPoint executable not found" }
    $sargs = @('/safemode')
    if ($openPath) { $sargs += ('"' + $openPath + '"') }
    try { Start-Process -FilePath $exe -ArgumentList $sargs | Out-Null } catch { Write-Dbg("PDDBG safemode start failed: " + $_.Exception.Message) }
    $deadline = (Get-Date).AddSeconds(60)
    while ((Get-Date) -lt $deadline) {
        Start-Sleep -Milliseconds 1200
        try {
            $a = [Runtime.InteropServices.Marshal]::GetActiveObject('PowerPoint.Application')
            if ($null -ne $a.Presentations) {
                $Script:State.com = $a
                $Script:State.kind = 'powerpoint'
                Write-Dbg("PDDBG safemode: attached")
                return $a
            }
        } catch {}
    }
    throw "safe mode attach failed"
}

function Cmd-Open($p) {
    $path = [string]$p.path
    if (-not (Test-Path -LiteralPath $path)) { throw "file not found: $path" }
    $app = Ensure-ComApp $path
    Write-Dbg("PDDBG open: engine ready, looking for presentation")
    try {
        $cnt = @($app.Presentations).Count
        Write-Dbg("PDDBG open: presCount=" + $cnt)
        $k = 0
        foreach ($z in $app.Presentations) {
            $k++
            $nm = ''; $fn = ''
            try { $nm = [string]$z.Name } catch {}
            try { $fn = [string]$z.FullName } catch {}
            Write-Dbg("PDDBG open: pres" + $k + " name=[" + $nm + "] full=[" + $fn + "]")
        }
    } catch {
        Write-Dbg("PDDBG open: enumerate failed " + $_.Exception.Message)
    }
    $pres = $null
    $deadline = (Get-Date).AddSeconds(60)
    $iter = 0
    while ((Get-Date) -lt $deadline -and $pres -eq $null) {
        $iter++
        if ($iter -le 3 -or ($iter % 5) -eq 0) { Write-Dbg("PDDBG open: iter=" + $iter) }
        $pres = Find-OpenPresentation $app $path
        if ($pres -eq $null) {
            if ($true) {
                Write-Dbg("PDDBG open: calling Presentations.Open")
                try {
                    $pres = $app.Presentations.Open($path, $true, $false, $false)
                    Write-Dbg("PDDBG open: Presentations.Open returned")
                } catch {
                    $msg = $_.Exception.Message
                    Write-Dbg("PDDBG open retry: " + $msg)
                    # A PowerPoint add-in (e.g. a broken MathType) can leave the
                    # automation object hollow (Presentations = $null). Restart
                    # PowerPoint once without add-ins and retry.
                    if (-not $Script:SafeTried -and ($msg -match 'Null|null|空|Presentations')) {
                        $Script:SafeTried = $true
                        try { $app = Restart-Ppt-SafeMode $path } catch { Write-Dbg("PDDBG safemode failed: " + $_.Exception.Message) }
                    }
                }
            }
            if ($pres -eq $null) { Start-Sleep -Milliseconds 1500 }
        }
    }
    if ($pres -eq $null) { throw ("could not open presentation: " + $path) }
    if ($Script:State.pres -ne $null -and $Script:State.pres -ne $pres) { Close-Pres }
    $Script:State.pres = $pres
    $Script:State.path = (Resolve-Path -LiteralPath $path).Path
    $Script:State.slideCount = $pres.Slides.Count
    $Script:State.slideWidth = $pres.PageSetup.SlideWidth
    $Script:State.slideHeight = $pres.PageSetup.SlideHeight
    $Script:State.notes = Get-Notes $pres
    try { $pres.SlideShowSettings.ShowPresenterView = 0 } catch {}
    $title = ''
    try { $title = $pres.Name } catch {}
    return @{
        app = $Script:State.kind
        slides = $Script:State.slideCount
        width = $Script:State.slideWidth
        height = $Script:State.slideHeight
        notes = $Script:State.notes
        title = $title
        path = $Script:State.path
    }
}

function Get-EngineInfo($spec) {
    $progId = ''
    $exe = ''
    try { $progId = [string]$spec.id } catch { }
    $clsId = ''
    try { $clsId = [string](Get-ItemProperty -Path ("Registry::HKEY_CLASSES_ROOT\" + $progId + "\CLSID") -ErrorAction Stop).'(default)' } catch { }
    $candidates = @()
    if ($spec.kind -eq 'powerpoint') { $candidates = @('POWERPNT.EXE') } else { $candidates = @('wpp.exe', 'wps.exe', 'wpsppt.exe') }
    foreach ($c in $candidates) {
        $f = Find-PptExe $c
        if ($f -and (Test-Path -LiteralPath $f)) { $exe = $f; break }
    }
    $ver = ''
    try {
        if ($exe) { $ver = (Get-Item -LiteralPath $exe).VersionInfo.FileVersion }
    } catch { }
    return @{
        kind = $spec.kind
        progId = $progId
        clsId = $clsId
        registered = ($clsId -ne '')
        exe = $exe
        exeExists = ($exe -ne '')
        exeVersion = $ver
        processes = @(Get-Process -Name ($spec.procs) -ErrorAction SilentlyContinue).Count
        installed = (($clsId -ne '') -or ($exe -ne ''))
    }
}

function Cmd-Engines($p) {
    $list = @()
    foreach ($spec in (Get-PptSpec)) {
        $i = Get-EngineInfo $spec
        if ($i.installed -or $i.registered) { $list += $i }
    }
    $cur = ''
    try { $cur = $Script:State.kind } catch { }
    return @{
        current = $cur
        preferred = $p.preferred
        engines = $list
        anyUsable = ($list.Count -gt 0)
    }
}

function Cmd-TopologyReport($p) {
    $screens = @()
    try {
        Add-Type -AssemblyName System.Windows.Forms -ErrorAction SilentlyContinue
        foreach ($s in [System.Windows.Forms.Screen]::AllScreens) {
            $screens += @{
                device = $s.DeviceName
                primary = $s.Primary
                x = [math]::Round($s.Bounds.X)
                y = [math]::Round($s.Bounds.Y)
                width = [math]::Round($s.Bounds.Width)
                height = [math]::Round($s.Bounds.Height)
            }
        }
    } catch { }
    $monitors = 0
    try {
        $monitors = @(Get-CimInstance -Namespace root\wmi -ClassName WmiMonitorID -ErrorAction Stop | Where-Object { $_.Active }).Count
    } catch { $monitors = 0 }
    $mirrored = ($monitors -gt $screens.Count)
    $mode = 'extend'
    if ($mirrored) { $mode = 'clone' }
    $switch = Join-Path ([Environment]::GetFolderPath('System')) 'DisplaySwitch.exe'
    return @{
        screens = $screens
        screenCount = $screens.Count
        monitorCount = $monitors
        mirrored = $mirrored
        mode = $mode
        canSwitch = (Test-Path -LiteralPath $switch)
        switchExe = $switch
        snapshot = $script:DisplaySnapshot.mode
    }
}

function Cmd-ClipFiles($p) {
    # CF_HDROP read requires an STA thread: spawn a short-lived STA host instead of failing silently
    $inner = 'Add-Type -AssemblyName System.Windows.Forms; $l = [System.Windows.Forms.Clipboard]::GetFileDropList(); @($l) | ForEach-Object { $_.ToString() } | ConvertTo-Json -Compress'
    $raw = ''
    try {
        $raw = (& powershell.exe -NoProfile -Sta -ExecutionPolicy Bypass -Command $inner 2>$null) -join "`n"
    } catch { $raw = '' }
    $files = @()
    if ($raw) {
        $trim = $raw.Trim()
        try {
            $obj = $trim | ConvertFrom-Json
            if ($obj -is [string]) { $files = @($obj) } else { $files = @($obj) }
        } catch { $files = @() }
    }
    return @{ files = @($files); raw = $raw.Substring(0, [Math]::Min(200, $raw.Length)) }
}

function Cmd-AclFix($p) {
    # only useful while running elevated: give the interactive user full control of our folders,
    # so a later non-elevated launch can use the same profile (Chromium dies otherwise).
    $user = "$env:USERDOMAIN\$env:USERNAME"
    $res = @()
    foreach ($d in @($p.dirs)) {
        if (-not $d) { continue }
        try { if (-not (Test-Path -LiteralPath $d)) { New-Item -ItemType Directory -Force -Path $d | Out-Null } } catch { }
        $out = ''
        try { $out = (& icacls.exe "$d" /grant "${user}:(OI)(CI)F" /T /C 2>&1) -join "`n" } catch { $out = "$_" }
        $res += @{ dir = "$d"; ok = ($LASTEXITCODE -eq 0); out = $out.Substring(0, [Math]::Min(200, $out.Length)) }
    }
    return @{ user = $user; results = @($res) }
}

function Cmd-PsList($p) {
    $ident = [System.Security.Principal.WindowsIdentity]::GetCurrent()
    $isAdmin = (New-Object System.Security.Principal.WindowsPrincipal($ident)).IsInRole([System.Security.Principal.WindowsBuiltInRole]::Administrator)
    $sids = @($ident.Groups | ForEach-Object { $_.Value })
    $il = 'Unknown'
    if ($sids -contains 'S-1-16-16384') { $il = 'System' }
    elseif ($sids -contains 'S-1-16-12288') { $il = 'High' }
    elseif ($sids -contains 'S-1-16-8192') { $il = 'Medium' }
    elseif ($sids -contains 'S-1-16-4096') { $il = 'Low' }
    elseif ($sids -contains 'S-1-16-2048') { $il = 'Restricted' }
    $all = @(Get-Process | Where-Object { $_.ProcessName -match 'POWERPNT|wps|kwpp|electron' })
    $named = @(Get-Process -Name 'POWERPNT' -ErrorAction SilentlyContinue)
    return @{
        user = $ident.Name
        elevated = [bool]$isAdmin
        integrityLevel = $il
        integritySids = @($sids | Where-Object { $_ -match '^S-1-16-' })
        session = (Get-Process -Id $PID).SessionId
        envSession = $env:SESSIONNAME
        appContainer = ((@($sids | Where-Object { $_ -match '^S-1-15-2-' })) -join ',')
        namedCount = $named.Count
        allCount = $all.Count
        items = @($all | ForEach-Object { @{ name = $_.ProcessName; id = $_.Id; session = $_.SessionId } })
    }
}

function Cmd-Attach($p) {
    # attach to an already running PowerPoint/WPS that has the file open (no automation launch)
    $path = [string]$p.path
    if (-not (Test-Path -LiteralPath $path)) { throw "file not found: $path" }
    $pnAll = @(Get-Process -Name 'POWERPNT' -ErrorAction SilentlyContinue)
    Write-Dbg("PDDBG attach: powerpnt processes=" + $pnAll.Count + " owned=" + $Script:State.startedPid)
    if ($pnAll.Count -gt 1 -and $Script:State.startedPid -gt 0) { Stop-OwnedShell | Out-Null }
    $app = Try-Attach-Com
    if ($app -eq $null) { throw "no running presentation engine to attach to" }
    if (-not $Script:State.kind) { try { $spec = @(Get-PptSpec)[0]; if ($spec) { $Script:State.kind = $spec.name } } catch { } }
    Write-Dbg("PDDBG attach: engine found, looking for presentation")
    $pres = Find-OpenPresentation $app $path
    if ($pres -eq $null) {
        # the engine is alive but has not opened our file yet: open it inside that instance
        try {
            Write-Dbg("PDDBG attach: opening file inside the running instance")
            $pres = $app.Presentations.Open($path, $true, $false, $false)
            Write-Dbg("PDDBG attach: opened inside instance")
        } catch {
            Write-Dbg("PDDBG attach open-in-instance failed: " + $_.Exception.Message)
            $pres = $null
        }
        if ($pres -eq $null) {
            try {
                $exePath = Find-PptExe 'POWERPNT.EXE'
                if ($exePath) {
                    Write-Dbg("PDDBG attach: handing file to running instance")
                    Start-Process -FilePath $exePath -ArgumentList ('"' + $path + '"') | Out-Null
                    for ($w = 0; $w -lt 12; $w++) {
                        Start-Sleep -Milliseconds 800
                        $pres = Find-OpenPresentation $app $path
                        if ($pres -ne $null) { break }
                    }
                }
            } catch { Write-Dbg("PDDBG attach handoff failed: " + $_.Exception.Message) }
        }
        if ($pres -eq $null) { $pres = Find-OpenPresentation $app $path }
    }
    if ($pres -eq $null) {
        $n = @(Get-Process -Name 'POWERPNT' -ErrorAction SilentlyContinue).Count
        $hint = ''
        if ($n -gt 1) { $hint = " (detected " + $n + " PowerPoint processes; close extra windows and retry)" }
        throw ("presentation not open in " + (Get-PptSpec).name + ": " + $path + $hint)
    }
    $full = (Resolve-Path -LiteralPath $path).Path
    $same = $false
    try { $same = ($Script:State.path -ne '' -and $Script:State.path -eq $full) } catch {}
    if (-not $same -and $Script:State.pres -ne $null) { Close-Pres }
    $Script:State.app = $app
    $Script:State.pres = $pres
    $Script:State.path = $full
    $Script:State.slideCount = $pres.Slides.Count
    $Script:State.slideWidth = $pres.PageSetup.SlideWidth
    $Script:State.slideHeight = $pres.PageSetup.SlideHeight
    $Script:State.notes = Get-Notes $pres
    try { $pres.SlideShowSettings.ShowPresenterView = 0 } catch {}
    $title = ''
    try { $title = $pres.Name } catch {}
    return @{
        app = $Script:State.kind
        slides = $Script:State.slideCount
        width = $Script:State.slideWidth
        height = $Script:State.slideHeight
        notes = $Script:State.notes
        title = $title
        path = $Script:State.path
        attached = $true
    }
}

function Get-ShowView {
    if ($Script:State.pres -eq $null) { return $null }
    try {
        $w = $Script:State.pres.SlideShowWindow
        if ($w -eq $null) { return $null }
        return $w.View
    } catch { return $null }
}

function Cmd-Play($p) {
    $pres = $Script:State.pres
    if ($pres -eq $null) { throw "no presentation open" }
    $ss = $pres.SlideShowSettings
    try { $ss.ShowPresenterView = 0 } catch {}
    try { $ss.LoopUntilStopped = 0 } catch {}
    $sw = $ss.Run()
    Start-Sleep -Milliseconds 900

    $pids = @()
    foreach ($proc in (Get-PptProcess)) { $pids += $proc.Id }
    $hwnd = [PD]::FindShowForPids([int[]]$pids)
    if ($hwnd -eq [IntPtr]::Zero) { $hwnd = [PD]::FindByClass('screenClass', $true) }
    if ($hwnd -ne [IntPtr]::Zero) {
        if ($p.bounds -ne $null) {
            $b = $p.bounds
            [PD]::SetWindowPos($hwnd, [IntPtr]::Zero, [int]$b.x, [int]$b.y, [int]$b.width, [int]$b.height, 0x0040) | Out-Null
        }
        [PD]::ShowWindow($hwnd, 5) | Out-Null
        [PD]::SetForegroundWindow($hwnd) | Out-Null
    }
    $rect = [PD]::RectStr($hwnd)
    return @{ hwnd = [int64]$hwnd; rect = $rect; pid = $pids }
}

function Get-Position {
    $v = Get-ShowView
    if ($v -eq $null) { return 0 }
    try { return [int]$v.CurrentShowPosition } catch { return 0 }
}

function Cmd-Status {
    $v = Get-ShowView
    $running = $false
    $state = -1
    if ($v -ne $null) {
        try { $state = [int]$v.State } catch {}
        $running = ($state -eq 1)
    }
    return @{
        running = $running
        state = $state
        position = (Get-Position)
        total = $Script:State.slideCount
        path = $Script:State.path
        kind = $Script:State.kind
    }
}

function Cmd-Goto($p) {
    $pres = $Script:State.pres
    if ($pres -eq $null) { throw "no presentation open" }
    $v = Get-ShowView
    if ($v -eq $null) { throw "not presenting" }
    $idx = [int]$p.index
    if ($idx -lt 1) { $idx = 1 }
    if ($idx -gt $Script:State.slideCount) { $idx = $Script:State.slideCount }
    $v.GotoSlide($idx)
    Start-Sleep -Milliseconds 120
    return @{ position = (Get-Position) }
}

function Cmd-Next {
    $v = Get-ShowView
    if ($v -eq $null) { throw "not presenting" }
    $v.Next()
    Start-Sleep -Milliseconds 100
    return @{ position = (Get-Position) }
}

function Cmd-Prev {
    $v = Get-ShowView
    if ($v -eq $null) { throw "not presenting" }
    $v.Previous()
    Start-Sleep -Milliseconds 100
    return @{ position = (Get-Position) }
}

function Cmd-Stop {
    if ($Script:State.pres -ne $null) {
        try { $Script:State.pres.SlideShowWindow.View.Exit() } catch {}
    }
    return @{ stopped = $true }
}

function Cmd-Notes($p) {
    $idx = [int]$p.index
    if ($idx -ge 1 -and $idx -le $Script:State.notes.Count) {
        return @{ text = [string]$Script:State.notes[$idx - 1] }
    }
    return @{ text = '' }
}

function Cmd-Thumbs($p) {
    $pres = $Script:State.pres
    if ($pres -eq $null) { throw "no presentation open" }
    $outDir = [string]$p.outDir
    if (-not (Test-Path -LiteralPath $outDir)) { New-Item -ItemType Directory -Path $outDir -Force | Out-Null }
    $w = 960; $h = 540
    if ($p.width -ne $null) { $w = [int]$p.width }
    if ($p.height -ne $null) { $h = [int]$p.height }
    $files = @()
    $n = $pres.Slides.Count
    for ($i = 1; $i -le $n; $i++) {
        $file = Join-Path $outDir ("slide-{0:D3}.png" -f $i)
        $ok = $false
        try {
            $pres.Slides.Item($i).Export($file, 'PNG', $w, $h)
            $ok = (Test-Path -LiteralPath $file)
        } catch {}
        $files += @{ index = $i; file = $file; ok = $ok }
    }
    return @{ files = $files; width = $w; height = $h }
}

function Cmd-Pdf($p) {
    $pres = $Script:State.pres
    if ($pres -eq $null) { throw "no presentation open" }
    $out = [string]$p.outPath
    $dir = Split-Path -Parent $out
    if ($dir -and -not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    if (Test-Path -LiteralPath $out) { Remove-Item -LiteralPath $out -Force }
    $done = $false
    try {
        $pres.SaveAs($out, 32)
        $done = (Test-Path -LiteralPath $out)
    } catch {}
    if (-not $done) {
        try {
            $pres.ExportAsFixedFormat($out, 2, 0, 1, 0, 1, 0, -1, 0, 0, -1, 0, 0)
            $done = (Test-Path -LiteralPath $out)
        } catch {}
    }
    if (-not $done) { throw "pdf export failed" }
    return @{ file = $out; size = (Get-Item -LiteralPath $out).Length }
}

function Cmd-Close {
    Close-Pres
    if ($Script:State.com -ne $null) {
        try { $Script:State.com.Quit() } catch {}
    }
    $Script:State.com = $null
    $Script:State.kind = ''
    return @{ closed = $true }
}

function Cmd-FindShow($p) {
    $pids = @()
    foreach ($proc in (Get-PptProcess)) { $pids += $proc.Id }
    if ($p.pid -ne $null) { $pids = @([int]$p.pid) }
    $hwnd = [PD]::FindShowForPids([int[]]$pids)
    if ($hwnd -eq [IntPtr]::Zero) { $hwnd = [PD]::FindByClass('screenClass', $true) }
    return @{ hwnd = [int64]$hwnd; rect = [PD]::RectStr($hwnd); cls = 'screenClass' }
}

function Cmd-MoveShow($p) {
    $hwnd = [IntPtr][int64]$p.hwnd
    if ($hwnd -eq [IntPtr]::Zero) { $hwnd = [PD]::FindByClass('screenClass', $true) }
    $b = $p.bounds
    [PD]::SetWindowPos($hwnd, [IntPtr]::Zero, [int]$b.x, [int]$b.y, [int]$b.width, [int]$b.height, 0x0040) | Out-Null
    [PD]::ShowWindow($hwnd, 5) | Out-Null
    [PD]::SetForegroundWindow($hwnd) | Out-Null
    return @{ hwnd = [int64]$hwnd; rect = [PD]::RectStr($hwnd) }
}

function Cmd-Focus($p) {
    $hwnd = [IntPtr][int64]$p.hwnd
    [PD]::ShowWindow($hwnd, 9) | Out-Null
    [PD]::SetForegroundWindow($hwnd) | Out-Null
    return @{ hwnd = [int64]$hwnd }
}

function Cmd-Capture($p) {
    $hwnd = [IntPtr][int64]$p.hwnd
    if ($hwnd -eq [IntPtr]::Zero) { throw "bad hwnd" }
    $path = [string]$p.path
    $maxW = 0
    if ($p.maxWidth -ne $null) { $maxW = [int]$p.maxWidth }
    $size = [PD]::Capture($hwnd, $path, $maxW)
    $ok = (Test-Path -LiteralPath $path) -and ((Get-Item -LiteralPath $path).Length -gt 1024)
    return @{ file = $path; size = $size; ok = $ok }
}

function Cmd-Windows {
    $list = @()
    $found = @()
    [void][PD]::EnumWindows({
        param($h, $l)
        $cls = [PD]::Cls($h)
        if ([PD]::IsWindowVisible($h)) {
            $rect = [PD]::RectArr($h)
            if ($rect[2] -gt 100 -and $rect[3] -gt 100) {
                $script:found += @{ hwnd = [int64]$h; cls = $cls; title = [PD]::Title($h); rect = $rect }
            }
        }
        return $true
    }, [IntPtr]::Zero)
    return @{ windows = $script:found }
}

$script:found = @()

function Cmd-Diag {
    $text = ''
    try { $text = [PDDiag]::Dump() } catch { $text = 'dump failed: ' + $_.Exception.Message }
    $count = 0
    try { $count = [PD]::CountActiveMonitors() } catch {}
    return @{ text = $text; monitorCount = $count; screens = @([System.Windows.Forms.Screen]::AllScreens).Count }
}

$script:DisplaySnapshot = @{ has = $false; mode = 'extend' }

function Get-CurrentDisplayMode {
    $d = Cmd-Displays
    if ($d.monitorCount -gt $d.screenCount) { return 'clone' }
    return 'extend'
}

function Invoke-DisplaySwitchExe([string]$flag) {
    # DisplaySwitch.exe may fail to initialise inside restricted tokens (0xc0000142) and pops a
    # hard loader error box; ErrorDialog=$false keeps that quiet and the caller treats failure as soft.
    $exe = Join-Path $env:SystemRoot 'System32\DisplaySwitch.exe'
    if (-not (Test-Path -LiteralPath $exe)) { return $false }
    try {
        $psi = New-Object System.Diagnostics.ProcessStartInfo
        $psi.FileName = $exe
        $psi.Arguments = $flag
        $psi.UseShellExecute = $false
        $psi.CreateNoWindow = $true
        $psi.ErrorDialog = $false
        $psi.WindowStyle = [System.Diagnostics.ProcessWindowStyle]::Hidden
        $proc = [System.Diagnostics.Process]::Start($psi)
        [void]$proc.WaitForExit(4000)
        return ($proc.HasExited -and $proc.ExitCode -eq 0)
    } catch {
        return $false
    }
}

function Test-DisplayTarget([string]$flag, $MonitorCount = $null) {
    # 先用 Screen API 快速判断（毫秒级）；monitorCount 只在 clone 判断时用到，由调用方缓存
    try { Add-Type -AssemblyName System.Windows.Forms -ErrorAction SilentlyContinue } catch { }
    $screens = @([System.Windows.Forms.Screen]::AllScreens).Count
    if ($flag -eq '/extend') { return ($screens -ge 2) }
    if ($flag -eq '/internal' -or $flag -eq '/external') { return ($screens -le 1) }
    if ($flag -eq '/clone') {
        if ($MonitorCount -eq $null) { $MonitorCount = (Cmd-Displays).monitorCount }
        return ($MonitorCount -gt $screens)
    }
    return $false
}

function Wait-DisplayTarget([string]$flag, [int]$ms = 1800, $MonitorCount = $null) {
    $deadline = (Get-Date).AddMilliseconds($ms)
    do {
        if (Test-DisplayTarget $flag $MonitorCount) { return $true }
        Start-Sleep -Milliseconds 150
    } while ((Get-Date) -lt $deadline)
    return (Test-DisplayTarget $flag $MonitorCount)
}

function Run-DisplaySwitch([string]$flag) {
    # SDC_TOPOLOGY_* 与 DISPLAYCONFIG_TOPOLOGY_* 一致：internal=1 clone=2 extend=4 external=8
    $topo = 0
    switch ($flag) {
        '/internal' { $topo = 0x1 }
        '/clone'    { $topo = 0x2 }
        '/extend'   { $topo = 0x4 }
        '/external' { $topo = 0x8 }
        default     { throw ("unknown DisplaySwitch flag: " + $flag) }
    }
    $mon = $null
    try { $mon = (Cmd-Displays).monitorCount } catch { }
    $attempts = @(
        @{ name = 'topology+supplied'; flags = [uint32]($topo -bor 0x10 -bor 0x80) },
        @{ name = 'topology';           flags = [uint32]($topo -bor 0x80) },
        @{ name = 'topology+allow';     flags = [uint32]($topo -bor 0x20 -bor 0x80) }
    )
    $tried = @()
    foreach ($a in $attempts) {
        $rc = -1
        try { $rc = [PD]::SetTopology($a.flags) } catch { $rc = -1 }
        $tried += @{ via = $a.name; rc = $rc }
        Write-Dbg(("PDDBG setdisplay " + $flag + " via " + $a.name + " rc=" + $rc))
        if ($rc -eq 0 -and (Wait-DisplayTarget $flag 1200 $mon)) {
            return @{ ok = $true; via = $a.name; rc = $rc; attempts = $tried }
        }
    }
    if (Invoke-DisplaySwitchExe $flag) {
        if (Wait-DisplayTarget $flag 900 $mon) { return @{ ok = $true; via = 'displayswitch.exe'; rc = 0; attempts = $tried } }
    }
    try { $d = Cmd-Displays } catch { $d = @{ screenCount = 0; monitorCount = 0 } }
    Write-Dbg("PDDBG setdisplay " + $flag + " failed; screens=" + $d.screenCount + " monitors=" + $d.monitorCount)
    return @{ ok = $false; via = $null; rc = -1; screens = $d.screenCount; monitors = $d.monitorCount; attempts = $tried }
}

function Cmd-SetDisplayMode($p) {
    $mode = [string]$p.mode
    if (-not $script:DisplaySnapshot.has) {
        $script:DisplaySnapshot.mode = Get-CurrentDisplayMode
        $script:DisplaySnapshot.has = $true
    }
    $target = $mode
    if ($mode -eq 'restore') { $target = $script:DisplaySnapshot.mode }
    $res = @{ ok = $false; via = $null; rc = -1 }
    switch ($target) {
        'extend'   { $res = Run-DisplaySwitch '/extend' }
        'clone'    { $res = Run-DisplaySwitch '/clone' }
        'internal' { $res = Run-DisplaySwitch '/internal' }
        'external' { $res = Run-DisplaySwitch '/external' }
        default    { throw ("unknown display mode: " + $mode) }
    }
    $d = Cmd-Displays
    return @{
        requested = $mode; target = $target; previous = $script:DisplaySnapshot.mode
        ok = [bool]$res.ok; via = $res.via; rc = $res.rc
        screens = $d.screenCount; monitors = $d.monitorCount; displays = $d
    }
}

# 在“桌面会话”里改显示拓扑：Electron 的子进程被装进 Chromium 的 Job（带 UI 限制），
# 调用 SetDisplayConfig 会拿到 ERROR_ACCESS_DENIED(5)。WMI 创建的进程父是 WmiPrvSE，
# 不受这个 Job 约束，实测 2 秒左右完成。
function Cmd-SetDisplayShell($p) {
  $mode = if ($p -and $p.mode) { [string]$p.mode } else { 'extend' }
  if (@('internal','clone','extend','external') -notcontains $mode) { return @{ ok = $false; error = "unknown mode $mode" } }
  $ps1 = Join-Path $PSScriptRoot 'switch-once.ps1'
  if (-not (Test-Path -LiteralPath $ps1)) { return @{ ok = $false; error = 'switch-once.ps1 missing' } }
  $work = Join-Path ([System.IO.Path]::GetTempPath()) 'presenterdeck-switch'
  try { New-Item -ItemType Directory -Force -Path $work | Out-Null } catch { }
  $req = Join-Path $work 'req.json'
  $out = Join-Path $work 'out.json'
  try { Set-Content -LiteralPath $req -Value (ConvertTo-Json @{ mode = $mode } -Compress) -Encoding UTF8 } catch { }
  if (Test-Path -LiteralPath $out) { try { Remove-Item -LiteralPath $out -Force } catch { } }
  $cmdline = 'powershell -NoProfile -ExecutionPolicy Bypass -File "' + $ps1 + '" "' + $req + '" "' + $out + '"'
  try {
    $r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $cmdline }
    if ($r.ReturnValue -ne 0) { return @{ ok = $false; error = "wmi launch rc=$($r.ReturnValue)" } }
  } catch {
    return @{ ok = $false; error = 'wmi launch failed: ' + $_.Exception.Message }
  }
  for ($i = 0; $i -lt 60; $i++) {
    Start-Sleep -Milliseconds 120
    if (Test-Path -LiteralPath $out) {
      try { return (Get-Content -LiteralPath $out -Raw | ConvertFrom-Json) } catch { }
    }
  }
  return @{ ok = $false; error = 'timeout waiting for switch result' }
}


function Dispatch($req) {
    $cmd = [string]$req.cmd
    $a = @{}
    if ($req.args -ne $null) { $a = $req.args }
    switch ($cmd) {
        'ping'      { Cmd-Ping }
        'pslist'    { Cmd-PsList $a }
        'clipfiles' { Cmd-ClipFiles $a }
        'aclfix'    { Cmd-AclFix $a }
        'engines'   { Cmd-Engines $a }
        'topology-report' { Cmd-TopologyReport $a }
        'displays'  { Cmd-Displays }
        'topology'  { Cmd-Topology $a.mode }
        'open'      { Cmd-Open $a }
        'attach'    { Cmd-Attach $a }
        'play'      { Cmd-Play $a }
        'status'    { Cmd-Status }
        'goto'      { Cmd-Goto $a }
        'next'      { Cmd-Next }
        'prev'      { Cmd-Prev }
        'stop'      { Cmd-Stop }
        'notes'     { Cmd-Notes $a }
        'thumbs'    { Cmd-Thumbs $a }
        'pdf'       { Cmd-Pdf $a }
        'close'     { Cmd-Close }
        'findshow'  { Cmd-FindShow $a }
        'moveshow'  { Cmd-MoveShow $a }
        'focus'     { Cmd-Focus $a }
        'capture'   { Cmd-Capture $a }
        'windows'   { Cmd-Windows }
        'diag'      { Cmd-Diag }
        'setdisplaymode' { Cmd-SetDisplayMode $a }
        'setdisplayshell' { Cmd-SetDisplayShell $a }
        default     { throw ("unknown command: " + $cmd) }
    }
}

function Invoke-Line([string]$line) {
    $line = $line.Trim()
    if ($line -eq '') { return }
    $req = $null
    try {
        $req = $line | ConvertFrom-Json
    } catch {
        Write-Err 0 ("bad json: " + $_.Exception.Message)
        return
    }
    $id = 0
    if ($req.id -ne $null) { $id = $req.id }
    try {
        $result = Dispatch $req
        Write-Ok $id $result
    } catch {
        $msg = $_.Exception.Message
        Write-Err $id ($msg + ' @ ' + $_.InvocationInfo.ScriptLineNumber)
    }
}

if ($Port -gt 0) {
    $listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $Port)
    $listener.Start()
    if ($PortFile) { [System.IO.File]::WriteAllText($PortFile, [string]$Port) }
    Write-Dbg ("listening on 127.0.0.1:" + $Port)
    $client = $null
    $deadline = [DateTime]::Now.AddSeconds(120)
    while ($client -eq $null -and [DateTime]::Now -lt $deadline) {
        try {
            $client = $listener.AcceptTcpClient()
        } catch {
            Start-Sleep -Milliseconds 200
        }
    }
    if ($client -eq $null) { exit 3 }
    $stream = $client.GetStream()
    $reader = New-Object System.IO.StreamReader($stream, (New-Object System.Text.UTF8Encoding($false)))
    $script:OutWriter = New-Object System.IO.StreamWriter($stream, (New-Object System.Text.UTF8Encoding($false)))
    $script:OutWriter.AutoFlush = $true
    Write-Dbg 'client connected'
    Write-Resp @{ id = 0; ok = $true; result = @{ ready = $true; pid = $PID; kind = 'agent'; transport = 'tcp' } }
    while ($true) {
        $line = $reader.ReadLine()
        if ($line -eq $null) { break }
        Invoke-Line $line
    }
    Write-Dbg 'client disconnected'
    try { $client.Close() } catch {}
    exit 0
}

Write-Resp @{ id = 0; ok = $true; result = @{ ready = $true; pid = $PID; kind = 'agent'; transport = 'stdio' } }

while ($true) {
    $line = [Console]::In.ReadLine()
    if ($line -eq $null) { break }
    Invoke-Line $line
}
