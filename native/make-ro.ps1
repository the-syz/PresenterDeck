param([string]$Path)
New-Item -ItemType Directory -Force -Path $Path | Out-Null
$me = "$env:USERDOMAIN\$env:USERNAME"
icacls $Path /deny "${me}:(OI)(CI)(W)" | Out-Null
'denied write for ' + $me
