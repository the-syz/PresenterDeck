. (Join-Path $PSScriptRoot 'display-state.ps1')
function Invoke-DisplaySwitchTask([string]$target) {
  if (@('extend','clone','internal','external') -notcontains $target) { throw ('Invalid display mode: ' + $target) }
  $before = [DisplayState]::Topology()
  if ($before -eq $target) { return @{ before=$before; actualMode=$before; exitCode=0; method='already-active' } }
  $svc = New-Object -ComObject Schedule.Service; $svc.Connect(); $folder = $svc.GetFolder('\')
  $name = 'PresenterDeck-Display-' + [guid]::NewGuid().ToString('N')
  $task = $svc.NewTask(0); $task.RegistrationInfo.Description = 'PresenterDeck temporary display switch'
  $task.Principal.LogonType = 3; $task.Principal.RunLevel = 0; $task.Settings.StartWhenAvailable = $true; $task.Settings.ExecutionTimeLimit = 'PT15S'
  $action = $task.Actions.Create(0); $action.Path = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
  $script = Join-Path $PSScriptRoot '..\tools\switch.ps1'; $action.Arguments = '-NoProfile -ExecutionPolicy Bypass -File "' + $script + '" ' + $target
  $registered = $folder.RegisterTaskDefinition($name,$task,6,$null,$null,3)
  try {
    [void]$registered.Run($null); $deadline = [DateTime]::UtcNow.AddSeconds(15); $actual = $before
    do { Start-Sleep -Milliseconds 150; $actual = [DisplayState]::Topology(); if ($actual -eq $target) { break } } while ([DateTime]::UtcNow -lt $deadline)
    if ($actual -ne $target) { throw ('Task Scheduler 未能切换到 ' + $target + '，实际模式为 ' + $actual) }
    return @{ before=$before; actualMode=$actual; exitCode=$registered.LastTaskResult; method='task-scheduler' }
  } finally { try { $folder.DeleteTask($name,0) } catch {} }
}@{ id=0; ok=$true; result=@{ready=$true; kind='system'; pid=$PID} } | ConvertTo-Json -Compress
while ($null -ne ($line = [Console]::ReadLine())) {
  $request = $null
  try {
    $request = $line | ConvertFrom-Json
    $result = switch ($request.cmd) {
      'ping' { @{ ready=$true } }
      'displays' { Read-DisplayState }
      'topology-report' { Read-DisplayState }
      'switch' { Invoke-DisplaySwitchTask ([string]$request.args.mode) }
      'clipfiles' { @{ files=@([System.Windows.Forms.Clipboard]::GetFileDropList()) } }
      default { throw ('Unknown system command: ' + $request.cmd) }
    }
    @{id=$request.id; ok=$true; result=$result} | ConvertTo-Json -Compress -Depth 8
  } catch {
    @{id=$request.id; ok=$false; error=$_.Exception.Message} | ConvertTo-Json -Compress
  }
}
