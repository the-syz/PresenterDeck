param(
    [string]$Path = "",
    [int]$MonitorIndex = 0,
    [string]$ShotPath = ""
)
$ErrorActionPreference = 'Stop'

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

if (-not $Path) { $Path = Join-Path $PSScriptRoot "..\test\sample.pptx" }
$Path = [System.IO.Path]::GetFullPath($Path)

Add-Type @"
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public class W32 {
    public delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
    [DllImport("user32.dll")] public static extern int GetWindowThreadProcessId(IntPtr h, out int pid);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder sb, int n);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
    [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
    public struct RECT { public int Left, Top, Right, Bottom; }

    public static List<IntPtr> AllWindows() {
        var list = new List<IntPtr>();
        EnumWindows(delegate(IntPtr h, IntPtr l) { list.Add(h); return true; }, IntPtr.Zero);
        return list;
    }
    public static string ClassName(IntPtr h) {
        var sb = new StringBuilder(256);
        GetClassName(h, sb, 256);
        return sb.ToString();
    }
    public static int PidOf(IntPtr h) {
        int p = 0;
        GetWindowThreadProcessId(h, out p);
        return p;
    }
    public static string RectOf(IntPtr h) {
        RECT r;
        if (!GetWindowRect(h, out r)) return "n/a";
        return string.Format("{0},{1} {2}x{3}", r.Left, r.Top, r.Right - r.Left, r.Bottom - r.Top);
    }
}
"@

function Say($k, $v) { Write-Output ("{0}={1}" -f $k, $v) }

$result = [ordered]@{}
$app = $null
$pres = $null
try {
    Say "ppt_path" $Path

    for ($attempt = 1; $attempt -le 4; $attempt++) {
        try {
            $app = New-Object -ComObject PowerPoint.Application
            Say "com_attempt" $attempt
            break
        } catch {
            Say "com_attempt_$attempt" $_.Exception.Message
            Start-Sleep -Seconds 4
        }
    }
    if (-not $app) { throw "COM create failed after retries" }
    $app.Visible = -1
    try { $app.DisplayAlerts = 1 } catch { }
    Say "ppt_version" $app.Version
    Start-Sleep -Milliseconds 600

    $pres = $app.Presentations.Open($Path, -1, 0, -1)
    Say "slides" $pres.Slides.Count

    $ss = $pres.SlideShowSettings
    try { $ss.ShowPresenterView = 0; Say "presenter_view_off" "ok" } catch { Say "presenter_view_off" ("fail: " + $_.Exception.Message) }
    try { $ss.ShowType = 1 } catch { }

    $sw = $ss.Run()
    Start-Sleep -Milliseconds 1500

    $ppPid = (Get-Process POWERPNT).Id
    Say "ppt_pid" $ppPid

    $cands = @()
    foreach ($h in [W32]::AllWindows()) {
        if ([W32]::PidOf($h) -eq $ppPid) {
            $cands += [pscustomobject]@{ Hwnd = $h; Class = [W32]::ClassName($h); Visible = [W32]::IsWindowVisible($h); Rect = [W32]::RectOf($h) }
        }
    }
    Say "windows" (($cands | ForEach-Object { "$($_.Class)|vis=$($_.Visible)|$($_.Rect)" }) -join " ; ")

    $showHwnd = ($cands | Where-Object { $_.Class -eq 'screenClass' -and $_.Visible } | Select-Object -First 1).Hwnd
    Say "show_hwnd" $showHwnd

    $view = $sw.View
    Say "pos_initial" $view.CurrentShowPosition
    Say "state_initial" $view.State

    $screens = [System.Windows.Forms.Screen]::AllScreens
    Say "screen_count" $screens.Count
    $scr = $screens[[Math]::Min($MonitorIndex, $screens.Count - 1)]
    Say "target_screen" ("{0} {1}" -f $scr.DeviceName, $scr.Bounds)

    if ($showHwnd -and $showHwnd -ne [IntPtr]::Zero) {
        $b = $scr.Bounds
        $ok = [W32]::SetWindowPos($showHwnd, [IntPtr]::Zero, $b.X, $b.Y, $b.Width, $b.Height, 0x0040)
        Say "setwindowpos" $ok
        Start-Sleep -Milliseconds 800
        Say "rect_after_move" ([W32]::RectOf($showHwnd))
    } else {
        Say "setwindowpos" "no-window"
    }

    $view.Next()
    Start-Sleep -Milliseconds 700
    Say "pos_after_next" $view.CurrentShowPosition
    $view.Next()
    Start-Sleep -Milliseconds 700
    Say "pos_after_next2" $view.CurrentShowPosition
    $view.GotoSlide(4) | Out-Null
    Start-Sleep -Milliseconds 500
    Say "pos_after_goto4" $view.CurrentShowPosition

    if ($ShotPath) {
        $b2 = $scr.Bounds
        $bmp = New-Object System.Drawing.Bitmap $b2.Width, $b2.Height
        $g = [System.Drawing.Graphics]::FromImage($bmp)
        $g.CopyFromScreen($b2.X, $b2.Y, 0, 0, $bmp.Size)
        $bmp.Save($ShotPath, [System.Drawing.Imaging.ImageFormat]::Png)
        $g.Dispose(); $bmp.Dispose()
        Say "screenshot" $ShotPath
    }

    # PDF export test (used for thumbnails / fallback rendering)
    $pdf = Join-Path ([System.IO.Path]::GetDirectoryName($Path)) "sample.pdf"
    try {
        $pres.SaveAs($pdf, 32)
        Say "pdf_export" ("ok " + $pdf + " " + (Get-Item $pdf).Length + " bytes")
    } catch {
        Say "pdf_export" ("fail: " + $_.Exception.Message)
    }

    $view.Exit()
    Start-Sleep -Milliseconds 600
} catch {
    Say "error" $_.Exception.Message
    Say "stack" $_.ScriptStackTrace
} finally {
    if ($pres) { try { $pres.Close() } catch { } }
    if ($app) { try { $app.Quit() } catch { } }
    [System.Runtime.InteropServices.Marshal]::CleanupUnusedObjectsInCurrentContext() | Out-Null
    Start-Sleep -Milliseconds 400
    $left = Get-Process POWERPNT -ErrorAction SilentlyContinue
    if ($left) { Say "powerpnt_left" ($left.Id -join ',') } else { Say "powerpnt_left" "none" }
    Say "done" "1"
}
