. (Join-Path $PSScriptRoot 'display-state.ps1')
@{ id=0; ok=$true; result=@{ready=$true; kind='system'; pid=$PID} } | ConvertTo-Json -Compress
while ($null -ne ($line = [Console]::ReadLine())) {
  $request = $null
  try {
    $request = $line | ConvertFrom-Json
    $result = switch ($request.cmd) {
      'ping' { @{ ready=$true } }
      'displays' { Read-DisplayState }
      'topology-report' { Read-DisplayState }
      'clipfiles' { @{ files=@([System.Windows.Forms.Clipboard]::GetFileDropList()) } }
      default { throw ('Unknown system command: ' + $request.cmd) }
    }
    @{id=$request.id; ok=$true; result=$result} | ConvertTo-Json -Compress -Depth 8
  } catch {
    @{id=$request.id; ok=$false; error=$_.Exception.Message} | ConvertTo-Json -Compress
  }
}
