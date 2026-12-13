param([string]$Path)
$errs = $null
$tokens = $null
[void][System.Management.Automation.Language.Parser]::ParseFile($Path, [ref]$tokens, [ref]$errs)
if ($errs -and $errs.Count -gt 0) {
  foreach ($e in $errs) { 'ERR ' + $e.Extent.StartLineNumber + ': ' + $e.Message }
  exit 1
}
'parse ok'
