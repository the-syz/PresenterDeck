'use strict';
// Check whether a PowerShell child of Electron can activate PowerPoint via DCOM.
const { app } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const OUT = path.join('D:', 'pd-temp', 'child-com.txt');

function log(s) {
  fs.appendFileSync(OUT, new Date().toISOString() + ' ' + s + '\n');
}

app.disableHardwareAcceleration();
app.whenReady().then(() => {
  log('electron ready, spawning powershell');
  const ps = spawn('powershell', ['-NoProfile', '-Command',
    'try { $a = New-Object -ComObject PowerPoint.Application; $n = $a.Presentations.Count; "READY count=$n"; try { $a.Presentations.Open("D:\\pd-temp\\deck\\sample.pptx", $true, $false, $false) | Out-Null; "OPEN ok" } catch { "OPEN err " + $_.Exception.Message } } catch { "ERR " + $_.Exception.Message }'
  ], { windowsHide: true });
  let out = '';
  ps.stdout.on('data', (d) => { out += d.toString(); });
  ps.stderr.on('data', (d) => { out += d.toString(); });
  ps.on('close', (code) => {
    log('powershell exit=' + code + ' out=' + out.replace(/\s+/g, ' ').slice(0, 500));
    setTimeout(() => app.quit(), 300);
  });
});
