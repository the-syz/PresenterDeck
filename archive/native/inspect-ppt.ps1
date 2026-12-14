Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$ErrorActionPreference = 'SilentlyContinue'

$procs = Get-Process POWERPNT
$procs | ForEach-Object { "proc pid=$($_.Id) title='$($_.MainWindowTitle)' hwnd=$($_.MainWindowHandle) responding=$($_.Responding)" }

foreach ($p in $procs) {
    if ($p.MainWindowHandle -ne 0) {
        $wsh = New-Object -ComObject WScript.Shell
        $null = $wsh.AppActivate($p.Id)
        Start-Sleep -Milliseconds 800
    }
}
Start-Sleep -Seconds 1

$b = [System.Windows.Forms.SystemInformation]::VirtualScreen
$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($b.X, $b.Y, 0, 0, $bmp.Size)
$out = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot "..\test\desktop.png"))
$bmp.Save($out, [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()
"saved $out"
