$id = [Security.Principal.WindowsIdentity]::GetCurrent()
$p = New-Object Security.Principal.WindowsPrincipal($id)
"user=$($id.Name)"
"elevated=$($p.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator))"
"integrity=$((whoami /groups | Select-String -Pattern 'Label') -join ';')"
"session=$((Get-Process -Id $PID).SessionId)"
"parent=$((Get-CimInstance Win32_Process -Filter "ProcessId=$PID").ParentProcessId)"
