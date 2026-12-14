Get-ChildItem 'HKCU:\Software\Microsoft\Office\PowerPoint\AddIns' | ForEach-Object {
  Write-Output ("== " + $_.PSChildName)
  (Get-ItemProperty -Path $_.PSPath) | Format-List * | Out-String | Write-Output
}
