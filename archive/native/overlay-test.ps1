param(
    [string]$Path = "",
    [string]$ShotPath = ""
)
$ErrorActionPreference = 'Stop'
Remove-Item Env:\ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public class PDX {
    public delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
    [DllImport("user32.dll")] public static extern int GetWindowThreadProcessId(IntPtr h, out int pid);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder sb, int n);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
    public static string Cls(IntPtr h) { var sb = new StringBuilder(256); GetClassName(h, sb, 256); return sb.ToString(); }
    public static IntPtr FindShow(int pid, string cls) {
        IntPtr found = IntPtr.Zero;
        EnumWindows(delegate(IntPtr h, IntPtr l) {
            int p; GetWindowThreadProcessId(h, out p);
            if (p != pid) return true;
            if (Cls(h) != cls) return true;
            if (!IsWindowVisible(h)) return true;
            found = h; return false;
        }, IntPtr.Zero);
        return found;
    }
}
"@

$root = Split-Path $PSScriptRoot -Parent
if (-not $Path) { $Path = Join-Path $root "test\sample.pptx" }
$Path = [System.IO.Path]::GetFullPath($Path)
if (-not $ShotPath) { $ShotPath = Join-Path $root "test\overlay-test.png" }
$ShotPath = [System.IO.Path]::GetFullPath($ShotPath)

$app = $null; $pres = $null
try {
    $app = New-Object -ComObject PowerPoint.Application
    $app.Visible = -1
    $pres = $app.Presentations.Open($Path, -1, 0, -1)
    $ss = $pres.SlideShowSettings
    $ss.ShowPresenterView = 0
    $sw = $ss.Run()
    Start-Sleep -Milliseconds 1800

    $pptProc = Get-Process POWERPNT | Select-Object -First 1
    $h = [PDX]::FindShow($pptProc.Id, 'screenClass')
    Write-Output ("show_hwnd=" + $h)
    [PDX]::ShowWindow($h, 5) | Out-Null
    [PDX]::SetForegroundWindow($h) | Out-Null
    Start-Sleep -Milliseconds 1200
    $fg = [PDX]::GetForegroundWindow()
    Write-Output ("fg_before_overlay=" + [PDX]::Cls($fg))

    & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'launch-task.ps1') -Script '..\spike\run-overlay.ps1' | Out-Null
    Start-Sleep -Seconds 9

    $els = @(Get-Process electron -ErrorAction SilentlyContinue)
    Write-Output ("electron_count=" + $els.Count)
    $fg2 = [PDX]::GetForegroundWindow()
    Write-Output ("fg_after_overlay=" + [PDX]::Cls($fg2))

    $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
    $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.CopyFromScreen($b.X, $b.Y, 0, 0, $bmp.Size)
    $bmp.Save($ShotPath, [System.Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose(); $bmp.Dispose()
    Write-Output ("screenshot=" + $ShotPath)

    taskkill /IM electron.exe /F 2>&1 | Out-Null
    $sw.View.Exit()
    Start-Sleep -Milliseconds 600
} catch {
    Write-Output ("error=" + $_.Exception.Message)
} finally {
    if ($pres) { try { $pres.Close() } catch {} }
    if ($app) { try { $app.Quit() } catch {} }
    Start-Sleep -Milliseconds 400
    Get-Process POWERPNT, electron -ErrorAction SilentlyContinue | Stop-Process -Force
    Write-Output "done"
}
