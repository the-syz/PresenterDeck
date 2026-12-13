param(
    [string]$Path = "",
    [string]$ShotPath = "",
    [string]$PrintPath = ""
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
if (-not $Path) { $Path = Join-Path $PSScriptRoot "..\test\sample.pptx" }
$Path = [System.IO.Path]::GetFullPath($Path)

Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public class PD {
    public delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
    [DllImport("user32.dll")] public static extern int GetWindowThreadProcessId(IntPtr h, out int pid);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder sb, int n);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern IntPtr GetTopWindow(IntPtr h);
    [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr h, uint cmd);
    [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr hdc, uint flags);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }

    public static string Cls(IntPtr h) {
        var sb = new StringBuilder(256);
        GetClassName(h, sb, 256);
        return sb.ToString();
    }
    public static IntPtr FindShow(int pid, string cls) {
        IntPtr found = IntPtr.Zero;
        EnumWindows(delegate(IntPtr h, IntPtr l) {
            int p;
            GetWindowThreadProcessId(h, out p);
            if (p != pid) return true;
            if (Cls(h) != cls) return true;
            if (!IsWindowVisible(h)) return true;
            found = h;
            return false;
        }, IntPtr.Zero);
        return found;
    }
    public static string RectStr(IntPtr h) {
        RECT r;
        if (!GetWindowRect(h, out r)) return "n/a";
        return string.Format("{0},{1} {2}x{3}", r.Left, r.Top, r.Right - r.Left, r.Bottom - r.Top);
    }
    public static int[] RectArr(IntPtr h) {
        RECT r;
        GetWindowRect(h, out r);
        return new int[] { r.Left, r.Top, r.Right - r.Left, r.Bottom - r.Top };
    }
}
"@

function Say($k, $v) { Write-Output ("{0}={1}" -f $k, $v) }

$app = $null; $pres = $null
try {
    $app = New-Object -ComObject PowerPoint.Application
    $app.Visible = -1
    $pres = $app.Presentations.Open($Path, -1, 0, -1)
    $ss = $pres.SlideShowSettings
    $ss.ShowPresenterView = 0
    $sw = $ss.Run()
    Start-Sleep -Milliseconds 1500

    $pptProc = Get-Process POWERPNT | Select-Object -First 1
    $h = [PD]::FindShow($pptProc.Id, 'screenClass')
    Say "show_hwnd" $h
    Say "rect" ([PD]::RectStr($h))

    if ($PrintPath) {
        $r = [PD]::RectArr($h)
        $bmp = New-Object System.Drawing.Bitmap $r[2], $r[3]
        $g = [System.Drawing.Graphics]::FromImage($bmp)
        $hdc = $g.GetHdc()
        $ok = [PD]::PrintWindow($h, $hdc, 2)
        $g.ReleaseHdc($hdc)
        $bmp.Save($PrintPath, [System.Drawing.Imaging.ImageFormat]::Png)
        $g.Dispose(); $bmp.Dispose()
        Say "printwindow" $ok
    }

    [PD]::SetForegroundWindow($h) | Out-Null
    Start-Sleep -Milliseconds 800
    $fg = [PD]::GetForegroundWindow()
    Say "foreground_class" ([PD]::Cls($fg))
    Say "foreground_is_show" ($fg -eq $h)

    $cur = [PD]::GetTopWindow([IntPtr]::Zero)
    $order = @()
    for ($i = 0; $i -lt 8 -and $cur -ne [IntPtr]::Zero; $i++) {
        $order += ("{0}[{1}]" -f [PD]::Cls($cur), [PD]::IsWindowVisible($cur))
        $cur = [PD]::GetWindow($cur, 2)
    }
    Say "zorder" ($order -join ' > ')

    if ($ShotPath) {
        $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
        $bmp2 = New-Object System.Drawing.Bitmap $b.Width, $b.Height
        $g2 = [System.Drawing.Graphics]::FromImage($bmp2)
        $g2.CopyFromScreen($b.X, $b.Y, 0, 0, $bmp2.Size)
        $bmp2.Save($ShotPath, [System.Drawing.Imaging.ImageFormat]::Png)
        $g2.Dispose(); $bmp2.Dispose()
        Say "screenshot" $ShotPath
    }

    $sw.View.Exit()
    Start-Sleep -Milliseconds 500
} catch {
    Say "error" $_.Exception.Message
    Say "line" $_.InvocationInfo.ScriptLineNumber
} finally {
    if ($pres) { try { $pres.Close() } catch {} }
    if ($app) { try { $app.Quit() } catch {} }
    Start-Sleep -Milliseconds 300
    Get-Process POWERPNT -ErrorAction SilentlyContinue | Stop-Process -Force
    Say "done" 1
}
