foreach ($d in @((Join-Path $env:APPDATA 'PresenterDeck'), (Join-Path $env:LOCALAPPDATA 'PresenterDeck'))) {
  if (Test-Path $d) {
    '== ' + $d
    (icacls $d | Select-Object -First 4) -join "`n"
  } else { 'missing: ' + $d }
}
'-- current user: ' + [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$p = New-Object System.Security.Principal.WindowsPrincipal([System.Security.Principal.WindowsIdentity]::GetCurrent())
'-- elevated: ' + $p.IsInRole([System.Security.Principal.WindowsBuiltInRole]::Administrator)
