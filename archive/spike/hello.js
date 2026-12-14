const fs = require('node:fs');
const path = require('node:path');
const logFile = path.join(__dirname, 'hello.log');
const log = (m) => fs.appendFileSync(logFile, `${new Date().toISOString()} ${m}\n`);

process.on('uncaughtException', (e) => log('uncaught ' + e.stack));
process.on('exit', (c) => log('exit ' + c));

log('boot type=' + process.type + ' electron=' + process.versions.electron);

const { app, BrowserWindow } = require('electron');
log('app type=' + typeof app);

app.disableHardwareAcceleration();
app.on('ready', () => {
  log('ready');
  const w = new BrowserWindow({ width: 480, height: 320, show: true });
  w.loadURL('data:text/html,<h1 style="font:32px sans-serif">hello electron</h1>');
  w.webContents.on('did-finish-load', () => log('did-finish-load'));
  setTimeout(() => { log('closing'); app.quit(); }, 4000);
});
app.on('window-all-closed', () => log('all-closed'));
