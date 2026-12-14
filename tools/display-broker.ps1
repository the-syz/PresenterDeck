param(
  [Parameter(Mandatory=$true)][string]$Token,
  [Parameter(Mandatory=$true)][string]$PortFile,
  [Parameter(Mandatory=$true)][string]$SwitchScript,
  [Parameter(Mandatory=$true)][string]$ReadyFile
)
$ErrorActionPreference = 'Stop'
$utf8 = New-Object System.Text.UTF8Encoding($false)
$powershell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$listener = New-Object System.Net.Sockets.TcpListener([Net.IPAddress]::Loopback,0)
$listener.Start()
[IO.File]::WriteAllText($PortFile,[string]$listener.LocalEndpoint.Port,$utf8)
$ready = $false
while ($true) {
  if (-not $ready) {
    [IO.File]::WriteAllText($ReadyFile,[string]$PID,$utf8)
    $ready = $true
  }
  $reader = $null
  $writer = $null
  $client = $null
  try {
    $client = $listener.AcceptTcpClient()
    $stream = $client.GetStream()
    $stream.ReadTimeout = 5000
    $reader = New-Object System.IO.StreamReader($stream,$utf8,$false,1024,$true)
    $writer = New-Object System.IO.StreamWriter($stream,$utf8,1024,$true)
    $writer.AutoFlush = $true
    $line = $reader.ReadLine()
    if ($null -eq $line) { continue }
    try {
      $request = $line | ConvertFrom-Json
      if ($request.token -cne $Token) { throw "Invalid display broker token" }
      if ($request.cmd -eq 'shutdown') {
        $writer.WriteLine('{"ok":true}')
        break
      }
      $mode = [string]$request.mode
      if (@('extend','clone','internal','external','status') -notcontains $mode) { throw ('Invalid display mode: ' + $mode) }
      $start = New-Object System.Diagnostics.ProcessStartInfo
      $start.FileName = $powershell
      $start.Arguments = '-NoProfile -ExecutionPolicy Bypass -File "' + $SwitchScript + '" ' + $mode
      $start.UseShellExecute = $false
      $start.CreateNoWindow = $true
      $start.RedirectStandardOutput = $true
      $start.RedirectStandardError = $true
      $child = [Diagnostics.Process]::Start($start)
      $stdout = $child.StandardOutput.ReadToEndAsync()
      $stderr = $child.StandardError.ReadToEndAsync()
      if (-not $child.WaitForExit(20000)) {
        try { $child.Kill() } catch {}
        throw 'Display switch script timed out.'
      }
      $child.WaitForExit()
      $raw = $stdout.Result.Trim()
      if (-not $raw) { throw (($stderr.Result.Trim()) -replace '\s+',' ') }
      $result = $raw | ConvertFrom-Json
      if ($child.ExitCode -ne 0 -and -not $result.error) { $result.error = ($stderr.Result.Trim() -replace '\s+',' ') }
      $writer.WriteLine(($result | ConvertTo-Json -Compress -Depth 8))
    } catch {
      $response = @{ok=$false;mode=[string]$request.mode;error=(($_.Exception.Message) -replace '\s+',' ')}
      $writer.WriteLine(($response | ConvertTo-Json -Compress))
    }
  } finally {
    if ($writer) { $writer.Dispose() }
    if ($reader) { $reader.Dispose() }
    if ($client) { $client.Dispose() }
  }
}
try { $listener.Stop() } catch {}
try { Remove-Item -LiteralPath $ReadyFile -Force -ErrorAction SilentlyContinue } catch {}
try { Remove-Item -LiteralPath $PortFile -Force -ErrorAction SilentlyContinue } catch {}
