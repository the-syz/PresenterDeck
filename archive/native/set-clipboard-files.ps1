param([string]$Path)
Add-Type -AssemblyName System.Windows.Forms
$c = New-Object System.Collections.Specialized.StringCollection
$c.Add($Path)
[System.Windows.Forms.Clipboard]::SetFileDropList($c)
'clipboard set: ' + $Path
