const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, screen } = require('electron');

const logFile = path.join(__dirname, 'overlay.log');
try { fs.writeFileSync(logFile, ''); } catch {}
const log = (m) => {
  try { fs.appendFileSync(logFile, `${new Date().toISOString()} ${m}\n`); } catch {}
};

process.on('uncaughtException', (e) => log('uncaught: ' + (e && e.stack ? e.stack : String(e))));

const durArg = process.argv.find((a) => a.startsWith('--dur='));
const DURATION = durArg ? parseInt(durArg.split('=')[1], 10) : 25000;

log('boot type=' + process.type + ' electron=' + process.versions.electron);
app.disableHardwareAcceleration();

app.whenReady().then(() => {
  log('ready');
  const d = screen.getPrimaryDisplay();
  log('display ' + JSON.stringify(d.bounds) + ' scale=' + d.scaleFactor);
  const win = new BrowserWindow({
    x: d.bounds.x,
    y: d.bounds.y,
    width: d.bounds.width,
    height: d.bounds.height,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: false,
    resizable: false,
    movable: false,
    hasShadow: false,
    fullscreenable: false,
    show: false,
    webPreferences: {
      backgroundThrottling: false,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.setAlwaysOnTop(true, 'screen-saver');
  win.setIgnoreMouseEvents(true, { forward: true });
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.loadFile(path.join(__dirname, 'overlay.html'));

  win.once('ready-to-show', () => {
    win.showInactive();
    log('shown');
  });
  win.webContents.on('did-finish-load', () => log('loaded'));
  win.webContents.on('render-process-gone', (e, details) => log('render-gone ' + JSON.stringify(details)));

  setTimeout(() => {
    log('closing');
    app.quit();
  }, DURATION);
});

app.on('window-all-closed', () => {
  log('all-closed');
  app.quit();
});
