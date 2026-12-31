'use strict';
const { app, BrowserWindow, ipcMain, dialog, screen, shell, clipboard } = require('electron');
const displayPortArg = process.argv.find(arg => arg.startsWith('--pd-display-port='));
if (displayPortArg) process.env.PD_DISPLAY_PORT = displayPortArg.slice('--pd-display-port='.length);
const displayTokenArg = process.argv.find(arg => arg.startsWith('--pd-display-token='));
if (displayTokenArg) process.env.PD_DISPLAY_TOKEN = displayTokenArg.slice('--pd-display-token='.length);

// Existing packaged and development launchers rely on this Windows startup mode.
if (process.platform === 'win32') {
  app.commandLine.appendSwitch('no-sandbox');
  app.commandLine.appendSwitch('disable-gpu-sandbox');
}


/* 从桌面/start 启动时 stdout/stderr 可能是个已经断开的管道：
 * 写一下就 EPIPE，而且 stream 的 error 事件不会被 try/catch 捕获，会直接崩主进程。
 * 这里先接管这两个流的错误，再把日志写成“失败就静音”。 */
var stdioBroken = false;
for (const stream of [process.stdout, process.stderr]) {
  try { stream.on('error', () => { stdioBroken = true; }); } catch (e) { }
}
process.on('uncaughtException', (err) => {
  const msg = String((err && err.message) || err || '');
  if (/EPIPE|EIO|ERR_STREAM_DESTROYED|write after end/i.test(msg)) { stdioBroken = true; return; }
  try { log('uncaught', msg, (err && err.stack) || ''); } catch (e) { }
});

const path = require('node:path');
const fs = require('node:fs');
const { Agent } = require('./agent');
const settings = require('./settings');
const i18n = require('../renderer/shared/i18n');
function uiText(text) { return settings.get('language') === 'en' ? i18n.t(text) : text; }
const { loadDeck, loadPdfDeck, DeckServer } = require('./deck');
const { DeckWatcher, SingleFileWatcher } = require('./deck-watcher');
const { isSingleHtml } = require('../pack/container');
const { SingleStore } = require('./single-project');
const { computeLayout: computeLayoutPure, swappedSettings } = require('./layout');
const { defaultMediaDir } = require('./paths');
const { createDisplayService, requestDisplayBroker } = require('./display');
const { startDisplayBroker } = require('./broker-start');
const { listenLocal } = require('./local-server');
const { actionForKey } = require('../shared/commands');

const RENDERER = path.join(__dirname, '..', 'renderer');
const APP_ICON = app.isPackaged
  ? path.join(process.resourcesPath, 'brand-icon.ico')
  : path.join(__dirname, '..', '..', 'packaging', 'assets', 'icon.ico');
const AGENT_SCRIPT = app.isPackaged
  ? path.join(process.resourcesPath, 'native', 'agent.ps1')
  : path.join(__dirname, '..', '..', 'native', 'agent.ps1');

if (process.platform === 'win32') app.setAppUserModelId('com.presenterdeck.app');
app.on('browser-window-created', (_event, win) => {
  try {
    if (fs.existsSync(APP_ICON)) win.setIcon(APP_ICON);
  } catch (e) {
    log('set window icon failed', e.message);
  }
});

let consoleWin = null;
let audienceWin = null;
let presenterWin = null;
let singleStore = null;
let showSingleWatcher = null;
let replacingPresenter = null;
let overlayWin = null;
let overlayMode = 'clear';
let audienceToolMode = 'clear';
function setAudienceTool(mode) {
  audienceToolMode = mode;
  if (audienceWin && !audienceWin.isDestroyed()) audienceWin.webContents.send('pd:overlay', {
    local: true, mode, color: settings.get('inkColor'), width: settings.get('inkWidth'),
  });
}


let agent = null;
let systemAgent = null;
let ppt = null;
let deckServer = null;
let assetServer = null;   // serves the player UI (presenter/audience/shared) even without a deck
let assetBase = null;
let lastFrame = null;

function startAssetServer() {
  if (assetBase) return assetBase;
  const http = require('node:http');
  const rendererDir = path.join(__dirname, '..', 'renderer');
  const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json; charset=utf-8' };
  assetServer = http.createServer((req, res) => {
    const url = String(req.url || '/');
    const m = url.split('?')[0].match(/^\/__pdeck\/(presenter|audience|shared)\/([A-Za-z0-9_.-]+)$/);
    if (!m) { res.writeHead(404).end('not found'); return; }
    const file = path.join(rendererDir, m[1], m[2]);
    let buf = null;
    try { buf = fs.readFileSync(file); } catch (e) { }
    if (!buf) { res.writeHead(404).end('missing'); return; }
    res.writeHead(200, { 'Content-Type': mime[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(buf);
  });
  listenLocal(assetServer).then(p => {
    assetBase = 'http://127.0.0.1:' + p;
    log('asset server on', assetBase);
  }).catch(error => log('asset server listen failed', error.message));
  return assetBase;
}

let deckThumbs = [];
let hostInfo = null;
let thumbWin = null;
let thumbnailGeneration = 0;
let html = null;
let htmlWatcher = null;          // watches the playing deck's folder for live edits
let htmlReloadTimer = null;
let htmlReloadBusy = false;
let htmlReloadPending = false;
let lastHotReload = null;        // { ok, at, slides?, title?, error? } — surfaced in state/publicState
let pptIssue = null; // { file, blocked, dialogTitle, message, at }
let displaySwitched = false; // we changed the topology for this show; only then restore
let preSwitchMode = null;    // 切换前是 clone / internal，结束放映时按它还原
let showBusy = 0; // while a long agent command runs, skip background polls
let stopping = false; // guard: windows closing during stopShow must not re-enter stopShow

let mirrorNotice = null;
let displaysCache = null;
let displaysCacheAt = 0;
let layout = { audienceId: null, presenterId: null, singleScreen: true };
let displayBusy = false;
let displayBusyMsg = '';

let mediaDir;
function initializeMediaDir() {
  try { return defaultMediaDir(); }
  catch (e) {
    const fallback = path.join(app.getPath('userData'), 'media');
    fs.mkdirSync(fallback, { recursive: true });
    return fallback;
  }
}

// A previous run "as administrator" can leave %APPDATA%\PresenterDeck un-writable.
// Chromium then fails to create its cache and the whole app dies before showing a window.
function dirWritable(dir) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const t = path.join(dir, '.w' + Date.now());
    fs.writeFileSync(t, 'x');
    fs.unlinkSync(t);
    return true;
  } catch (err) { return false; }
}

// Direct launches (Explorer, a desktop shortcut, or the single-file portable
// wrapper) keep the same portable profile as the legacy PowerShell launcher.
// An explicit --user-data-dir remains authoritative for tests and side-by-side runs.
if (app.isPackaged && !app.commandLine.hasSwitch('user-data-dir')) {
  const profileRoot = process.env.PORTABLE_EXECUTABLE_DIR || path.dirname(process.execPath);
  try {
    app.setPath('userData', path.join(profileRoot, '.presenterdeck-data'));
  } catch (e) {
    log('portable profile selection failed', e.message);
  }
}

if (!dirWritable(app.getPath('userData'))) {
  const alt = path.join(process.env.LOCALAPPDATA || require('node:os').tmpdir(), 'PresenterDeck-profile');
  try {
    fs.mkdirSync(alt, { recursive: true });
    app.setPath('userData', alt);
    try { fs.appendFileSync(path.join(alt, 'profile-fallback.log'), new Date().toISOString() + ' userData was not writable, using ' + alt + '\n'); } catch (e) { }
  } catch (err) { }
}

const gotSingleLock = app.requestSingleInstanceLock();
if (!gotSingleLock) app.quit();
app.on('second-instance', (_event, argv) => {
  if (consoleWin) { if (consoleWin.isMinimized()) consoleWin.restore(); consoleWin.show(); consoleWin.focus(); }
});

mediaDir = initializeMediaDir();

let BUILD_STAMP = '?';
try { BUILD_STAMP = fs.statSync(app.getAppPath()).mtime.toISOString().slice(5, 16).replace('T', ' '); } catch { }

function log(...a) {
  const line = new Date().toISOString() + ' ' + a.join(' ') + '\n';
  try {
    const dir0 = app.isPackaged ? path.join(process.env.LOCALAPPDATA || process.env.TEMP || '.', 'PresenterDeck') : path.join(__dirname, '..', '..');
    fs.mkdirSync(dir0, { recursive: true });
    fs.appendFileSync(path.join(dir0, 'boot.log'), line);
  } catch (e) {}
  if (!stdioBroken) { try { process.stderr.write(line); } catch (e) { stdioBroken = true; } }
  const targets = [path.join(mediaDir, 'app.log')];
  try { targets.push(path.join(app.getPath('userData'), 'app.log')); } catch (e) {}
  try { targets.push(path.join(app.getPath('appData'), 'presenterdeck-media', 'app.log')); } catch (e) {}
  for (const f of targets) {
    try { fs.appendFileSync(f, line); return; } catch (e) {}
  }
}

function getAgent() {
  if (!agent) {
    agent = new Agent({ scriptPath: AGENT_SCRIPT, onLog: (m) => log('agent', m) });
  }
  return agent;
}

function getSystemAgent() {
  if (!systemAgent) systemAgent = new Agent({ scriptPath: path.join(path.dirname(AGENT_SCRIPT), 'system.ps1'), onLog: m => log('system', m) });
  return systemAgent;
}

let refreshingDisplays = null;

function screensOnly() {
  return screen.getAllDisplays().map((d, i) => ({
    id: d.id,
    x: d.bounds.x,
    y: d.bounds.y,
    width: d.bounds.width,
    height: d.bounds.height,
    scaleFactor: d.scaleFactor,
    primary: d.id === screen.getPrimaryDisplay().id,
    label: (d.label && String(d.label).trim())
      ? String(d.label).trim()
      : ('显示器 ' + (i + 1) + (d.id === screen.getPrimaryDisplay().id ? '（主）' : '')),
  }));
}

function ensureScreensCache() {
  if (!displaysCache) {
    const screens = screensOnly();
    displaysCache = { screens, monitors: { monitorCount: screens.length, screenCount: screens.length, mirrored: false } };
    displaysCacheAt = Date.now();
  }
  return displaysCache;
}

async function getDisplays(force) {
  const now = Date.now();
  if (!force && displaysCache && now - displaysCacheAt < 4000) return displaysCache;
  if (refreshingDisplays) return refreshingDisplays;
  refreshingDisplays = (async () => {
    const screens = screen.getAllDisplays().map((d, i) => ({
    id: d.id,
    x: d.bounds.x,
    y: d.bounds.y,
    width: d.bounds.width,
    height: d.bounds.height,
    scaleFactor: d.scaleFactor,
    primary: d.id === screen.getPrimaryDisplay().id,
    label: '显示器 ' + (i + 1) + (d.id === screen.getPrimaryDisplay().id ? '（主）' : ''),
  }));
  let monitors = { monitorCount: screens.length, screenCount: screens.length, mirrored: false };
  if (screens.length >= 2 && !force) {
    displaysCache = { screens, monitors };
    displaysCacheAt = Date.now();
    return displaysCache;
  }
  try {
    const r = await getSystemAgent().call('displays', {}, 8000);
    if (r.host) hostInfo = r.host;
    monitors = {
      monitorCount: r.monitorCount || screens.length,
      screenCount: r.screenCount || screens.length,
      mirrored: !!r.mirrored,
      connectedCount: r.connectedCount || 0,
      activeDevice: r.activeDevice || '',
      mode: r.mode || null,
      raw: r,
    };
    } catch (e) {
      log('displays failed', e.message);
    }
    displaysCache = { screens, monitors };
    displaysCacheAt = Date.now();
    return displaysCache;
  })().finally(() => { refreshingDisplays = null; });
  return refreshingDisplays;
}


// 插上/拔掉传屏器、Win+P 切扩展或复制时，Electron 会发这些事件：
// 这里把它们变成“刷新显示 → 重算布局 → 放映中的窗口跟着搬家”，不用重启程序。
function watchDisplays() {
  const onChange = (tag) => {
    displaysCache = null;
    displaysCacheAt = 0;
    getDisplays(true).then(() => {
      computeLayout();
      const busy = (ppt && ppt.state.active) || !!html;
      if (busy) { try { moveAllToDisplays(); } catch (e) { log('relayout failed', String((e && e.message) || e)); } }
      broadcast();
      log('displays changed', tag, JSON.stringify({ screens: (displaysCache.screens || []).length, layout }));
    }).catch((e) => log('displays changed failed', String((e && e.message) || e)));
  };
  for (const ev of ['display-added', 'display-removed', 'display-metrics-changed']) {
    screen.on(ev, () => onChange(ev));
  }
  // 有些投屏器/虚拟显示器不会触发 Electron 的 display-* 事件，兜一层 3 秒轮询（只读本地 API，开销很小）
  let sig = '';
  try { sig = JSON.stringify(screen.getAllDisplays().map((x) => [x.id, x.bounds.x, x.bounds.y, x.bounds.width, x.bounds.height])); } catch { }
  setInterval(() => {
    let now = '';
    try { now = JSON.stringify(screen.getAllDisplays().map((x) => [x.id, x.bounds.x, x.bounds.y, x.bounds.width, x.bounds.height])); } catch { return; }
    if (now !== sig) { sig = now; onChange('poll'); }
  }, 3000);
}

function computeLayout() {
  const s = settings.get();
  const { screens, monitors } = displaysCache || { screens: [], monitors: {} };
  const pure = computeLayoutPure({ screens, monitors, settings: s });
  layout = { audienceId: pure.audienceId, presenterId: pure.presenterId, singleScreen: pure.singleScreen, mode: pure.mode, reason: pure.reason };
  return layout;
}

function boundsOf(id) {
  const d = (displaysCache.screens || []).find((x) => x.id === id);
  return d ? { x: d.x, y: d.y, width: d.width, height: d.height } : null;
}

function publicState() {
  return {
    host: hostInfo,
    displays: (displaysCache && displaysCache.screens) || [],
    monitors: (displaysCache && displaysCache.monitors) || {},
    layout,
    settings: settings.get(),
    session: currentSessionState(),
    pptIssue,
    displayBusy,
    displayBusyMsg,
    mirrorNotice,
    hotReload: lastHotReload,
  };
}

function currentSessionState() {
  if (ppt && ppt.state.active) return ppt.publicState();
  if (html) {
    return {
      kind: html ? (html.deck.mode === 'pdf' ? 'pdf' : 'html') : 'html',
      active: true,
      deck: {
        title: html.deck.title,
        slides: html.deck.slides,
        mode: html.deck.mode,
        width: html.deck.width,
        height: html.deck.height,
        folder: html.deck.sourceFile || html.deck.folder,
        workFolder: html.deck.folder,
        sourceKind: html.deck.sourceKind || 'folder',
      },
      index: html.index,
      step: html.step,
      total: html.deck.slides.length,
      ended: !!html.ended,
    };
  }
  return null;
}

function broadcastLanguage() {
  const language = settings.get('language') === 'en' ? 'en' : 'zh';
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed()) w.webContents.send('pd:language', language);
  }
}

function broadcast() {
  const st = publicState();
  for (const w of [consoleWin, presenterWin, audienceWin]) {
    if (w && !w.isDestroyed()) w.webContents.send('pd:state', st);
  }
}

function createConsole() {
  consoleWin = new BrowserWindow({
    width: 1020,
    height: 720,
    minWidth: 880,
    minHeight: 600,
    title: 'PresenterDeck [b' + BUILD_STAMP + ']',
    backgroundColor: '#0f1218',
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, '..', 'preload', 'preload.js'), contextIsolation: true },
  });
  consoleWin.loadFile(path.join(RENDERER, 'console', 'index.html'));
  // a file dropped outside our handlers must never replace the UI with the file itself
  consoleWin.webContents.on('will-navigate', (ev, url) => {
    log('console will-navigate blocked', String(url).slice(0, 120));
    ev.preventDefault();
  });
  consoleWin.on('closed', () => { consoleWin = null; });
  attachKeys(consoleWin);
}

function attachKeys(win) {
  win.webContents.on('before-input-event', (event, input) => {
    if (!currentSessionState()) return;
    const action = actionForKey(input);
    if (!action) return;
    event.preventDefault();
    if (layout.singleScreen && html && ['ink','laser','clear'].includes(action)) {
      setAudienceTool(action === audienceToolMode ? 'clear' : action);
      return;
    }
    if (action === 'stop' && audienceToolMode !== 'clear') { setAudienceTool('clear'); return; }
    if (action === 'next') onNextKey();
    else if (action === 'prev') onPrevKey();
    else if (action === 'stop') stopShow().catch(error => log('stop failed', error.message));
    else if (action === 'refresh') broadcast();
    else if (['black', 'white'].includes(action)) toggleBlank(action);
    else { ensureOverlay(); setOverlayMode(action === overlayMode ? 'clear' : action); }
  });
}

let blankMode = 'none';
async function toggleBlank(mode) {
  if (!ppt && !html) return;
  blankMode = blankMode === mode ? 'none' : mode;
  ensureOverlay();
  setOverlayMode(blankMode === 'none' ? 'clear' : blankMode);
}

async function onNextKey() {
  log('key next');
  if (ppt && ppt.state.active) { try { await ppt.next(); } catch (e) { log('next', e.message); } return; }
  if (html) nextHtml();
}
async function onPrevKey() {
  log('key prev');
  if (ppt && ppt.state.active) { try { await ppt.prev(); } catch (e) { log('prev', e.message); } return; }
  if (html) prevHtml();
}

/* ---------------- audience / presenter / overlay windows ---------------- */

function createAudience(displayId, pageUrl) {
  const b = boundsOf(displayId);
  if (!b) return null;
  if (audienceWin && !audienceWin.isDestroyed()) audienceWin.destroy();
  audienceWin = new BrowserWindow({
    x: b.x, y: b.y, width: b.width, height: b.height,
    frame: false,
    thickFrame: false,
    fullscreen: false,
    fullscreenable: false,
    resizable: false,
    movable: false,
    skipTaskbar: true,
    backgroundColor: '#000000',
    show: false,
    webPreferences: { preload: path.join(__dirname, '..', 'preload', 'preload.js'), contextIsolation: true },
  });
  audienceWin.loadURL(pageUrl || ('file:///' + path.join(RENDERER, 'audience', 'viewer.html').replace(/\\/g, '/')));
  audienceWin.once('ready-to-show', () => {
    if (!audienceWin || audienceWin.isDestroyed()) return;
    // fullscreen at creation with explicit bounds does not cover the taskbar on Windows:
    // create windowed, then switch to real fullscreen once it exists
    const b2 = boundsOf(displayId);
    audienceWin.show();
    if (b2) {
      // exact monitor bounds + top-most: this covers the taskbar without Windows' maximized borders
      audienceWin.setBounds({ x: b2.x, y: b2.y, width: b2.width, height: b2.height });
      audienceWin.setAlwaysOnTop(true, 'screen-saver');
      audienceWin.setSkipTaskbar(true);
      audienceWin.setMenuBarVisibility(false);
    }
    if (!(layout && layout.singleScreen)) audienceWin.setAlwaysOnTop(true, 'screen-saver');
    // Windows can still paint the taskbar above a freshly shown window: re-assert once it is visible
    setTimeout(() => {
      if (!audienceWin || audienceWin.isDestroyed()) return;
      try {
        if (b) audienceWin.setBounds({ x: b.x, y: b.y, width: b.width, height: b.height });
        audienceWin.setAlwaysOnTop(true, 'screen-saver');
        audienceWin.moveTop();
        audienceWin.focus();
      } catch (e) { }
    }, 350);
    audienceWin.focus();
    setTimeout(() => {
      if (!audienceWin || audienceWin.isDestroyed()) return;
      log('audience', 'fullscreen=' + audienceWin.isFullScreen(), 'rect=' + JSON.stringify(audienceWin.getBounds()));
    }, 1500);
  });
  attachKeys(audienceWin);
  return audienceWin;
}

function createPresenter(displayId, opts = {}) {
  if (presenterWin && !presenterWin.isDestroyed()) {
    replacingPresenter = presenterWin;
    presenterWin.destroy();
  }
  const b = displayId != null ? boundsOf(displayId) : null;
  const winOpts = {
    title: uiText('PresenterDeck — 演讲者视图'),
    backgroundColor: '#111418',
    show: false,
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, '..', 'preload', 'preload.js'), contextIsolation: true },
  };
  if (b && !opts.windowed) {
    // no fullscreen flag: Windows' fullscreen path keeps maximized borders and misses the taskbar,
    // so place the window on exact monitor bounds and raise it instead
    Object.assign(winOpts, { x: b.x, y: b.y, width: b.width, height: b.height, frame: false, thickFrame: false,
      resizable: false, movable: false, skipTaskbar: true });
  } else {
    Object.assign(winOpts, { width: 760, height: 620, alwaysOnTop: !!opts.alwaysOnTop });
  }
  log('createPresenter', 'display=' + displayId, 'windowed=' + !!opts.windowed, 'url=' + String(opts.url || 'file').slice(0, 80));
  presenterWin = new BrowserWindow(winOpts);
  if (opts.url) presenterWin.loadURL(opts.url);
  else presenterWin.loadFile(path.join(RENDERER, 'presenter', 'index.html'));
  presenterWin.once('ready-to-show', () => {
    if (!presenterWin || presenterWin.isDestroyed()) return;
    if (!opts.windowed) {
      // a presenter window must sit above editors/terminals, like PowerPoint's own
      if (b) presenterWin.setBounds({ x: b.x, y: b.y, width: b.width, height: b.height });
      presenterWin.setAlwaysOnTop(true, 'screen-saver');
      presenterWin.setSkipTaskbar(true);
      presenterWin.setMenuBarVisibility(false);
      presenterWin.show();
      presenterWin.focus();
    } else {
      presenterWin.showInactive();
    }
  });
  attachKeys(presenterWin);
  const win = presenterWin;
  if (replacingPresenter && replacingPresenter.isDestroyed()) replacingPresenter = null;
  win.on('closed', () => {
    if (presenterWin === win) presenterWin = null;
    // closing the presenter window ends the whole show (like PowerPoint's Exit Show),
    // but replacing the window during a layout change must not end it
    if (win === replacingPresenter || stopping) return;
    if (presenterWin && presenterWin !== win) return; // a newer presenter window took over
    if (!(ppt || html)) return;
    log('presenter closed -> stop show');
    stopShow().catch(() => { });
  });
  return presenterWin;
}

function createOverlay(displayId) {
  // use the monitor bounds, not the audience window: a black screen must cover the taskbar too
  const disp = screen.getAllDisplays().find((d) => d.id === displayId);
  const b = disp ? { x: disp.bounds.x, y: disp.bounds.y, width: disp.bounds.width, height: disp.bounds.height } : boundsOf(displayId);
  if (!b) return null;
  if (overlayWin && !overlayWin.isDestroyed()) overlayWin.destroy();
  overlayWin = new BrowserWindow({
    x: b.x, y: b.y, width: b.width, height: b.height,
    frame: false, transparent: true, backgroundColor: '#00000000',
    hasShadow: false, skipTaskbar: true, resizable: false, movable: false,
    focusable: false, fullscreenable: false, show: false,
    webPreferences: { preload: path.join(__dirname, '..', 'preload', 'preload.js'), contextIsolation: true },
  });
  overlayWin.setAlwaysOnTop(true, 'screen-saver', 2);
  overlayWin.setIgnoreMouseEvents(true, { forward: true });
  overlayWin.webContents.on('did-finish-load', () => {
    if (!overlayWin || overlayWin.isDestroyed()) return;
    overlayWin.webContents.send('pd:overlay', { mode: overlayMode, color: settings.get('inkColor'), width: settings.get('inkWidth') });
  });
  overlayWin.loadFile(path.join(RENDERER, 'overlay', 'index.html'));
  overlayWin.once('ready-to-show', () => {
    // never leave an invisible always-on-top window on screen: it swallows OS drag&drop
    if (overlayMode === 'ink' || overlayMode === 'black' || overlayMode === 'white') overlayWin.showInactive();
  });
  return overlayWin;
}

function setOverlayMode(mode) {
  overlayMode = mode;
  if (!overlayWin || overlayWin.isDestroyed()) return;
  overlayWin.webContents.send('pd:overlay', { mode, color: settings.get('inkColor'), width: settings.get('inkWidth') });
  if (presenterWin && !presenterWin.isDestroyed() && presenterWin.isVisible()) {
    presenterWin.setAlwaysOnTop(true, 'screen-saver');
    presenterWin.focus();
  }
  if (mode === 'laser') {
    try { overlayWin.setAlwaysOnTop(true, 'screen-saver', 2); overlayWin.moveTop(); } catch (e) { }
    overlayWin.setIgnoreMouseEvents(true, { forward: true });
    overlayWin.showInactive();
    overlayWin.webContents.send('pd:overlay', { mode: 'laser', color: settings.get('inkColor'), width: settings.get('inkWidth') });
    overlayMode = 'laser';
    return overlayMode;
  }
  if (mode === 'ink') {
    try { overlayWin.setAlwaysOnTop(true, 'screen-saver', 2); overlayWin.moveTop(); } catch (e) { }
    overlayWin.setIgnoreMouseEvents(false);
    overlayWin.showInactive();
  } else if (mode === 'black' || mode === 'white') {
    try {
      const disp = screen.getAllDisplays().find((d) => d.id === layout.audienceId);
      if (disp) overlayWin.setBounds({ x: disp.bounds.x, y: disp.bounds.y, width: disp.bounds.width, height: disp.bounds.height });
      overlayWin.setAlwaysOnTop(true, 'screen-saver', 2);
      overlayWin.moveTop();
    } catch (e) { }
    overlayWin.setIgnoreMouseEvents(true, { forward: true });
    overlayWin.showInactive();
  } else {
    // 'none' / 'clear': keep the window hidden, otherwise it covers the app and blocks file drops
    overlayWin.setIgnoreMouseEvents(true, { forward: true });
    overlayWin.hide();
  }
  broadcast();
}

// Optional Office integration is loaded only when a PPT is explicitly opened.
async function startPpt(file, opts = {}) {
  if (!opts.attachOnly && settings.get('pptLive') !== true) {
    throw new Error('PPT_LIVE_DISABLED: PPT 接口未启用，请使用 HTML 或 PDF。');
  }
  showBusy++;
  try {
    const { openPpt } = require('./integrations/ppt-controller');
    return await openPpt(file, opts, {
      getAgent, settings, mediaDir, log,
      prepare: async () => { if (html) stopHtml(); destroyShowWindows(); if (ppt) await ppt.close(); },
      setSession: (value) => { ppt = value; },
      setIssue: (value) => { pptIssue = value; broadcast(); },
      getBounds: async () => { await layoutShow(); return boundsOf(layout.audienceId); },
      onState: broadcast,
      onChange: (c) => { broadcast(); if (c && c.index != null) highlightBroadcast(c.index); },
      onFrame: (f) => {
        lastFrame = f;
        for (const win of [presenterWin, consoleWin]) if (win && !win.isDestroyed()) win.webContents.send('pd:frame', f);
      },
      onReady: () => { ensurePresenter(true); broadcast(); },
    });
  } finally { showBusy--; }
}

function highlightBroadcast(index) {
  if (presenterWin && !presenterWin.isDestroyed()) presenterWin.webContents.send('pd:highlight', { index });
}

async function layoutShow() {
  await ensureDisplayReady();
}

/**
 * Windows 的四种投影模式只有“扩展”能用两块屏：
 *   extend  → 直接双屏
 *   clone   → 复制：两个桌面同一个画面，只能单屏；问用户要不要临时切扩展
 *   single  → 仅电脑屏幕 / 仅第二屏幕：只有一个桌面；若检测到第二块屏在线，也问一次
 * 用户选择“就在当前屏”只对本次生效；选“以后不再问”才写进设置。
 */
async function attemptExtendSwitch() {
  setDisplayBusy(true, '正在切换到「扩展」…');
  const t0 = Date.now();
  let sw = null;
  try { sw = await displayService.switchMode('extend'); } catch (e) { sw = { ok: false, error: String((e && e.message) || e) }; }
  const ok = !!(sw && sw.ok);
  log('extend attempt', JSON.stringify({ ok, screens: sw && sw.screens, ms: Date.now() - t0, error: sw && sw.error }));
  setDisplayBusy(false);
  if (ok) { computeLayout(); mirrorNotice = null; }
  else { mirrorNotice = { mode: layout.mode, failed: true, error: sw && sw.error }; broadcast(); }
  return { ok, sw };
}

let builtinDisplayBroker = null;
let builtinDisplayBrokerAttempt = null;

function stopBuiltinDisplayBroker() {
  if (!builtinDisplayBroker) return;
  try { builtinDisplayBroker.stop(); } catch (e) { }
  builtinDisplayBroker = null;
}

// The exe is the primary entry point. Start the same loopback-only display
// broker that the bundled fallback launcher used, so direct shortcuts retain
// mirror/extend switching without opening a console window.
function ensureBuiltinDisplayBroker() {
  if (process.env.PD_DISPLAY_PORT) return Promise.resolve(true);
  if (!app.isPackaged) return Promise.resolve(false);
  if (builtinDisplayBroker) return Promise.resolve(true);
  if (!builtinDisplayBrokerAttempt) {
    builtinDisplayBrokerAttempt = (async () => {
      try {
        const temp = path.join(app.getPath('userData'), 'temp');
        fs.mkdirSync(temp, { recursive: true });
        const broker = await startDisplayBroker({
          resources: process.resourcesPath,
          temp,
          userData: app.getPath('userData'),
          env: process.env,
        });
        // A legacy launcher may have supplied its own broker while we started.
        if (process.env.PD_DISPLAY_PORT) {
          broker.stop();
          return true;
        }
        builtinDisplayBroker = broker;
        process.env.PD_DISPLAY_PORT = String(broker.port);
        process.env.PD_DISPLAY_TOKEN = broker.token;
        log('built-in display broker ready', 'port=' + broker.port);
        return true;
      } catch (e) {
        log('built-in display broker failed', e && e.message || String(e));
        return false;
      } finally {
        builtinDisplayBrokerAttempt = null;
      }
    })();
  }
  return builtinDisplayBrokerAttempt;
}

async function applyDisplayMode(mode) {
  if (!process.env.PD_DISPLAY_PORT) await ensureBuiltinDisplayBroker();
  return requestDisplayBroker(mode);
}

const displayService = createDisplayService({
  log,
  apply: applyDisplayMode,
  refresh: async () => { await getDisplays(true); computeLayout(); return displaysCache; },
});

async function ensureDisplayReady() {
  await getDisplays(true).catch(() => {});
  computeLayout();
  if (layout.mode === 'extend') return;
  const mon = (displaysCache && displaysCache.monitors) || {};
  if (Math.max(mon.connectedCount || 0, mon.monitorCount || 0) < 2 && layout.mode !== 'clone') return;
  const policy = settings.get('mirrorPolicy');
  if (policy === 'stay') return;
  if (policy === 'ask') {
    const result = await dialog.showMessageBox(consoleWin, { type: 'question', message: uiText('临时切换到扩展显示？'), detail: uiText('演示结束后尝试恢复原模式。'), buttons: [uiText('切到扩展'), uiText('保持当前模式')], defaultId: 0, cancelId: 1 });
    if (result.response !== 0) return;
  }
  const previous = mon.mode || (layout.mode === 'clone' ? 'clone' : null);
  if (!previous) { mirrorNotice = { mode: layout.mode, failed: true, error: '未能确认当前显示拓扑，请按 Win+P 选择扩展。' }; broadcast(); return; }
  const result = await attemptExtendSwitch();
  if (result.ok) { displaySwitched = true; preSwitchMode = previous; }
}

function setDisplayBusy(busy, msg) {
  displayBusy = !!busy;
  displayBusyMsg = msg || '';
  broadcast();
}

/* ---------------- html flow ---------------- */

async function buildDeckThumbs(deck, generation) {
  if (generation !== thumbnailGeneration || !html || html.deck !== deck) return;
  const server = deckServer;
  let jobWindow;
  const all = (deck.slides || []).length;
  const total = all; // every page gets a thumbnail in the presenter overview strip
  if (!all || !deckServer) return;
  deckThumbs = [];
  sendDeckThumbs(false);
  try {
    jobWindow = new BrowserWindow({
      show: false,
      width: deck.width || 1280,
      height: deck.height || 720,
      webPreferences: { offscreen: false, paintWhenInitiallyHidden: true, backgroundThrottling: false },
    });
    thumbWin = jobWindow;
    for (let i = 1; i <= total; i++) {
      if (generation !== thumbnailGeneration || deckServer !== server) return;
      const url = server.slideUrl(i);
      if (!url) { deckThumbs.push(null); continue; }
      try {
        await jobWindow.loadURL(url);
        await new Promise((r) => setTimeout(r, deck.mode === 'pdf' ? 1100 : 450));
        if (generation !== thumbnailGeneration) return;
        const img = await jobWindow.webContents.capturePage();
        deckThumbs.push('data:image/png;base64,' + img.toPNG().toString('base64'));
      } catch (e) {
        if (generation !== thumbnailGeneration) return;
        deckThumbs.push(null);
      }
      sendDeckThumbs(i === total);
      const pw = presenterWin;
      if (!pw || pw.isDestroyed()) break;
    }
  } finally {
    try { if (jobWindow && !jobWindow.isDestroyed()) jobWindow.destroy(); } catch { }
    if (thumbWin === jobWindow) thumbWin = null;
    if (generation === thumbnailGeneration) sendDeckThumbs(true);
    log('deck thumbs built', deckThumbs.filter(Boolean).length + '/' + total);
  }
}

function sendDeckThumbs(done) {
  if (!presenterWin || presenterWin.isDestroyed()) return;
  try {
    presenterWin.webContents.send('pd:deckThumbs', { list: deckThumbs.slice(), done: !!done });
  } catch { }
}

function loadAnyDeck(source) {
  const full = path.resolve(String(source || ''));
  if (isSingleHtml(full)) {
    const project = singleStore.ensure(full);
    const deck = loadDeck(project.workDir);
    deck.sourceFile = project.file;
    deck.sourceKind = 'single';
    return deck;
  }
  return loadDeck(full);
}

async function startDeck(folderOrDeck) {
  const deck = typeof folderOrDeck === 'string' ? loadAnyDeck(folderOrDeck) : folderOrDeck;
  if (ppt && ppt.state.active) await ppt.close();
  stopHtml();
  destroyShowWindows();
  // re-read the topology: a cold start can still see the old (mirrored) layout
  await getDisplays(true).catch(() => { });
  deckServer = new DeckServer({ rendererDir: RENDERER });
  const base = await deckServer.start(deck);
  deckServer.baseUrl = base;
  html = { deck, index: 1, step: deck.slides[0] && deck.slides[0].steps ? 1 : 0, base };
  if (typeof folderOrDeck === 'string') settings.save({ lastDeckFolder: deck.sourceFile || folderOrDeck, lastSourceKind: 'html' });
  else log('deck started', deck.mode, deck.title, 'pages=' + deck.slides.length);
  await layoutShow();
  createAudience(layout.audienceId, base + '/__pdeck/audience/viewer.html');
  ensurePresenter(true);
  broadcast();
  setTimeout(sendSlideToAudience, 700);
  deckThumbs = [];
  const generation = thumbnailGeneration;
  setTimeout(() => { buildDeckThumbs(deck, generation).catch((e) => log('deck thumbs failed', String(e).slice(0, 160))); }, 1400);
  // Live editing: an AI / external editor rewriting the deck folder updates the running show.
  if (deck.sourceFile) {
    try {
      const project = singleStore.open(deck.sourceFile);
      if (showSingleWatcher) showSingleWatcher.stop();
      showSingleWatcher = new SingleFileWatcher(project.file, {
        onChange: () => {
          try {
            if (!html || !html.deck || html.deck.sourceFile !== project.file) return;
            if (project.syncFromSingle()) scheduleHtmlHotReload();
          } catch (e) { log('single hot sync failed', String(e && e.message || e).slice(0, 200)); }
        },
      });
      showSingleWatcher.start();
    } catch (e) { log('single watcher start failed', String(e && e.message || e).slice(0, 160)); }
  } else if (deck.folder && deck.mode === 'deck') {
    try {
      if (htmlWatcher) htmlWatcher.stop();
      htmlWatcher = new DeckWatcher(deck.folder, { onChange: () => scheduleHtmlHotReload() });
      htmlWatcher.start();
    } catch (e) { log('deck watcher start failed', String(e && e.message || e).slice(0, 160)); }
  }
  return currentSessionState();
}

function scheduleHtmlHotReload() {
  clearTimeout(htmlReloadTimer);
  htmlReloadTimer = setTimeout(() => { applyHtmlHotReload().catch((e) => log('hot reload crashed', String(e && e.message || e).slice(0, 200))); }, 160);
}

/** Re-read the deck folder from disk while a show is running, keeping the current page/step. */
async function applyHtmlHotReload() {
  if (!html || !html.deck || html.deck.mode !== 'deck') return;
  if (htmlReloadBusy) { htmlReloadPending = true; return; }
  htmlReloadBusy = true;
  const folder = html.deck.folder;
  try {
    let fresh;
    try { fresh = loadDeck(folder); }
    catch (e) {
      lastHotReload = { ok: false, at: Date.now(), error: String(e && e.message || e).slice(0, 240) };
      log('hot reload skipped', lastHotReload.error);
      return;
    }
    if (!html || html.deck.folder !== folder) return;
    if (fresh.mode !== 'deck') throw new Error('演示格式已变化');
    const prevRel = (html.deck.slides[html.index - 1] || {}).rel || null;
    let newIndex = Math.min(html.index, fresh.slides.length || 1);
    let newStep = 0;
    if (prevRel) {
      const pos = fresh.slides.findIndex((s) => s.rel === prevRel);
      if (pos >= 0) newIndex = pos + 1;
    }
    const ns = fresh.slides[newIndex - 1];
    newStep = ns && ns.steps ? Math.max(1, Math.min(ns.steps, html.step || 1)) : 0;
    const oldRel = prevRel;
    if (html.deck.sourceFile) { fresh.sourceFile = html.deck.sourceFile; fresh.sourceKind = 'single'; }
    else if (html.deck.sourceKind) fresh.sourceKind = html.deck.sourceKind;
    html.deck = fresh;
    html.index = newIndex;
    html.step = newStep;
    html.ended = false;
    if (deckServer) { deckServer.deck = fresh; try { deckServer.bumpVersion(); } catch (e) { } }
    lastHotReload = { ok: true, at: Date.now(), slides: fresh.slides.length, title: fresh.title, index: newIndex, step: newStep, followed: !!(oldRel && fresh.slides[newIndex - 1] && fresh.slides[newIndex - 1].rel === oldRel) };
    log('hot reload', 'slides=' + fresh.slides.length, 'index=' + newIndex, 'step=' + newStep);
    sendSlideToAudience();
    htmlStateBroadcast();
    // thumbnails: rebuild from the new sources
    deckThumbs = [];
    thumbnailGeneration++;
    const generation = thumbnailGeneration;
    sendDeckThumbs(false);
    setTimeout(() => {
      if (html && html.deck === fresh) buildDeckThumbs(fresh, generation).catch((e) => log('deck thumbs failed', String(e).slice(0, 160)));
    }, 500);
  } catch (e) {
    lastHotReload = { ok: false, at: Date.now(), error: String(e && e.message || e).slice(0, 240) };
    log('hot reload failed', lastHotReload.error);
  } finally {
    htmlReloadBusy = false;
    broadcast();
    if (htmlReloadPending) { htmlReloadPending = false; scheduleHtmlHotReload(); }
  }
}

async function startPdf(file) {
  const deck = loadPdfDeck(file);
  return startDeck(deck);
}

async function exportPptToPdf(file) {
  const { dialog } = require('electron');
  const defaultPath = path.join(path.dirname(file), path.basename(file, path.extname(file)) + '.pdf');
  const r = await dialog.showSaveDialog(consoleWin, {
    title: uiText('导出 PDF 用于兼容模式播放'),
    defaultPath,
    filters: [{ name: 'PDF', extensions: ['pdf'] }],
  });
  if (r.canceled || !r.filePath) return null;
  if (!ppt || !ppt.state.active) throw new Error(uiText('请先打开演示文稿'));
  const out = await getAgent().call('pdf', { outPath: r.filePath }, 300000);
  log('ppt exported to pdf', out && out.file, out && out.size);
  return r.filePath;
}

function destroyShowWindows() {
  if (overlayWin && !overlayWin.isDestroyed()) { overlayWin.destroy(); overlayWin = null; }
  if (audienceWin && !audienceWin.isDestroyed()) { audienceWin.destroy(); audienceWin = null; }
}

function presenterUrl() {
  const base = (html && deckServer) ? (deckServer.baseUrl || deckServer.base || '') : (assetBase || startAssetServer() || '');
  if (!base) return null;
  return base + '/__pdeck/presenter/index.html';
}

function stopHtml() {
  audienceToolMode = 'clear';
  clearTimeout(htmlReloadTimer);
  htmlReloadTimer = null;
  if (htmlWatcher) { try { htmlWatcher.stop(); } catch (e) { } htmlWatcher = null; }
  if (showSingleWatcher) { try { showSingleWatcher.stop(); } catch (e) { } showSingleWatcher = null; }
  lastHotReload = null;
  thumbnailGeneration++;
  if (deckServer) { deckServer.stop(); deckServer = null; }
  deckThumbs = [];
  try { if (thumbWin && !thumbWin.isDestroyed()) thumbWin.destroy(); } catch { }
  thumbWin = null;
  html = null;
}

function ensurePresenter(forceRecreate) {
  const s = settings.get();
  const url = presenterUrl();
  const canShow = layout.presenterId != null || s.presenterOnSingleScreen;
  log('ensurePresenter', 'canShow=' + canShow, 'presenterId=' + layout.presenterId, 'url=' + String(url).slice(0, 80), 'single=' + layout.singleScreen);
  if (!canShow) return null;
  if (!presenterWin || presenterWin.isDestroyed() || forceRecreate) {
    return createPresenter(layout.presenterId, (layout.singleScreen || layout.presenterId == null)
      ? { windowed: true, alwaysOnTop: true, url }
      : { url });
  }
  return presenterWin;
}

function deckSlideUrl(index) {
  if (!html || !deckServer) return null;
  return html.deck.mode === 'reveal'
    ? deckServer.base + '/index.html'
    : deckServer.slideUrl(index);
}

function htmlStateBroadcast() {
  broadcast();
}

function goHtml(index, step) {
  if (!html) return;
  const total = html.deck.slides.length || 0;
  html.index = Math.max(1, Math.min(total || 1, index));
  const sl = html.deck.slides[html.index - 1];
  const maxStep = sl && sl.steps ? sl.steps : 0;
  html.step = step == null ? (maxStep ? 1 : 0) : Math.max(0, Math.min(maxStep, step));
  sendSlideToAudience();
  htmlStateBroadcast();
}

function sendSlideToAudience() {
  if (!html) return;
  const total = html.deck.slides.length;
  const nextIndex = html.index + 1;
  const msg = {
    type: 'pd:slide',
    index: html.index,
    step: html.step,
    url: deckSlideUrl(html.index),
    nextUrl: html.deck.mode === 'reveal' ? null : deckServer.slideUrl(nextIndex),
    slide: html.deck.slides[html.index - 1] || null,
    nextSlide: html.deck.slides[nextIndex - 1] || null,
    transition: (html.deck.slides[html.index - 1] || {}).transition || null,
    deckTitle: html.deck.title,
    total,
    width: html.deck.width,
    height: html.deck.height,
    reveal: html.deck.mode === 'reveal',
    ended: !!html.ended,
  };
  if (audienceWin && !audienceWin.isDestroyed()) audienceWin.webContents.send('pd:slide', msg);
  if (presenterWin && !presenterWin.isDestroyed()) presenterWin.webContents.send('pd:slide', msg);
}

function nextHtml() {
  if (!html) return;
  // 已经在结束页：再触发一次「下一页」就退出放映
  if (html.ended) { stopShow('html-ended'); return; }
  const total = html.deck.slides.length;
  const cur = html.deck.slides[html.index - 1];
  const steps = cur ? (cur.steps || 0) : 0;
  if (html.step < steps) { html.step++; }
  else if (html.index < total) {
    html.index = Math.min(total, html.index + 1);
    const nx = html.deck.slides[html.index - 1];
    html.step = nx && nx.steps ? 1 : 0;
  } else {
    // 最后一页最后一步：进入结束页（单击/键盘/「下一页」都走这里）
    html.ended = true;
    sendSlideToAudience(); htmlStateBroadcast();
    return;
  }
  sendSlideToAudience(); htmlStateBroadcast();
}

function prevHtml() {
  if (!html) return;
  if (html.ended) { html.ended = false; sendSlideToAudience(); htmlStateBroadcast(); return; }
  if (html.step > 0) html.step--;
  else { html.index = Math.max(1, html.index - 1); const prev = html.deck.slides[html.index - 1]; html.step = prev && prev.steps ? 1 : 0; }
  sendSlideToAudience(); htmlStateBroadcast();
}

/* ---------------- stop everything ---------------- */

async function stopShow(reason) {
  if (stopping) return;
  stopping = true;
  try { log('stop show', reason || 'no-reason', (new Error().stack || '').split('\n').slice(2, 4).join(' | ').slice(0, 160)); } catch (e) { }
  try {
  if (ppt) { await ppt.close(); ppt = null; }
  if (html) { stopHtml(); }
  destroyShowWindows();
  if (presenterWin && !presenterWin.isDestroyed()) { presenterWin.close(); presenterWin = null; }
  if (settings.get('restoreDisplayMode') && displaySwitched) {
    displaySwitched = false;
    const target = preSwitchMode || 'clone';
    preSwitchMode = null;
    let r;
    try { r = await displayService.switchMode(target); } catch (error) { r = { ok: false, error: error.message }; }
    if (!r.ok) { displaySwitched = true; preSwitchMode = target; mirrorNotice = { failed: true, error: '恢复显示模式失败：' + r.error }; }
    log('restore display', target, JSON.stringify(r));
}
  broadcast();
  } finally { stopping = false; }
}

/* ---------------- ipc ---------------- */

function registerIpc() {
  require('./editor').registerEditor({ BrowserWindow, ipcMain, dialog, rendererDir: RENDERER, singleStore, app });
  ipcMain.handle('pd:getState', async () => {
    ensureScreensCache();
    computeLayout();
    if (!showBusy && Date.now() - displaysCacheAt > 15000 && !refreshingDisplays) {
      getDisplays().catch(() => {});
    }
    return publicState();
  });

  ipcMain.handle('pd:refreshDisplays', async () => {
    const d = await getDisplays(true);
    computeLayout();
    broadcast();
    return d;
  });
  ipcMain.handle('pd:tryExtend', async () => {
    const previous = (displaysCache && displaysCache.monitors && displaysCache.monitors.mode) || (layout.mode === 'clone' ? 'clone' : null);
    const rs = await attemptExtendSwitch();
    if (rs.ok && previous) { displaySwitched = true; preSwitchMode = previous; }
    if (rs.ok) {
      try { if (html) ensurePresenter(true); } catch (e) { }
      try { moveAllToDisplays(); } catch (e) { }
      broadcast();
    }
    return rs;
  });


  ipcMain.handle('pd:setSettings', async (e, patch) => {
    settings.save(patch);
    computeLayout();
    broadcast();
    if (patch && Object.prototype.hasOwnProperty.call(patch, 'language')) broadcastLanguage();
    return settings.get();
  });

  ipcMain.handle('pd:getLanguage', async () => settings.get('language') === 'en' ? 'en' : 'zh');
  ipcMain.handle('pd:setLanguage', async (e, language) => {
    const value = language === 'en' ? 'en' : 'zh';
    settings.save({ language: value });
    broadcastLanguage();
    return value;
  });

  ipcMain.handle('pd:choosePpt', async () => {
    const r = await dialog.showOpenDialog(consoleWin, {
      title: uiText('选择演示文稿'), properties: ['openFile'],
      filters: [{ name: uiText('PowerPoint / WPS 演示文稿'), extensions: ['pptx', 'ppt', 'ppsx', 'pps', 'dps'] }],
    });
    return r.canceled ? null : r.filePaths[0];
  });

  ipcMain.handle('pd:chooseDeck', async () => {
    const r = await dialog.showOpenDialog(consoleWin, { title: uiText('选择网页演示文件夹'), properties: ['openDirectory'] });
    return r.canceled ? null : r.filePaths[0];
  });
  ipcMain.handle('pd:chooseSingle', async () => {
    const r = await dialog.showOpenDialog(consoleWin, {
      title: uiText('选择单文件 HTML 演示'), properties: ['openFile'],
      filters: [{ name: uiText('PresenterDeck 单文件演示'), extensions: ['html', 'htm'] }],
    });
    return r.canceled ? null : r.filePaths[0];
  });

  ipcMain.handle('pd:openPpt', async (e, file) => startPpt(file));

  // dropping a file only *loads* it: starting a show is the explicit button's job
  ipcMain.handle('pd:preparePath', async (e, target) => {
    try {
      const full = path.resolve(String(target || ''));
      const st = fs.statSync(full);
      const ext = path.extname(full).toLowerCase();
      if (st.isDirectory()) {
        const deck = loadDeck(full);
        return { ok: true, kind: 'html', value: full, title: deck.title, slides: deck.slides.length };
      }
      if (['.pptx', '.ppt', '.ppsx', '.pps', '.potx'].includes(ext)) {
        return { ok: true, kind: 'ppt', value: full, title: path.basename(full) };
      }
      if (ext === '.pdf') {
        const deck = loadPdfDeck(full);
        return { ok: true, kind: 'html', value: full, title: deck.title, slides: deck.slides.length };
      }
      if (['.html', '.htm'].includes(ext)) {
        if (isSingleHtml(full)) {
          const deck = loadAnyDeck(full);
          return { ok: true, kind: 'html', value: full, title: deck.title, slides: deck.slides.length, single: true };
        }
        const dir = path.dirname(full);
        const deck = loadDeck(dir);
        return { ok: true, kind: 'html', value: dir, title: deck.title, slides: deck.slides.length };
      }
      return { ok: false, error: '不支持的文件类型：' + (ext || '未知') };
    } catch (err) {
      return { ok: false, error: String(err && err.message || err) };
    }
  });

  ipcMain.handle('pd:pasteFiles', async () => {
    // a file copied in Explorer arrives as CF_HDROP ("FileNameW"): UTF-16LE list, NUL separated
    const out = [];
    try {
      const buf = clipboard.readBuffer('FileNameW');
      if (buf && buf.length > 2) {
        let chars = [];
        for (let i = 0; i + 1 < buf.length; i += 2) {
          const ch = buf.readUInt16LE(i);
          if (ch === 0) {
            if (!chars.length) break;
            out.push(Buffer.from(Uint16Array.from(chars).buffer).toString('utf16le'));
            chars = [];
          } else {
            chars.push(ch);
          }
        }
      }
    } catch (err) { log('pasteFiles buffer failed', String((err && err.message) || err)); }
    if (!out.length) {
      try {
        const r = await getSystemAgent().call('clipfiles', {}, 15000);
        const list = Array.isArray(r.files) ? r.files : (r.files ? [r.files] : []);
        for (const f of list) if (f && fs.existsSync(f)) out.push(String(f));
        log('pasteFiles via agent', JSON.stringify(out).slice(0, 300));
      } catch (err) { log('pasteFiles agent failed', String((err && err.message) || err)); }
    }
    if (!out.length) {
      const txt = String(clipboard.readText() || '').trim().replace(/^"|"$/g, '');
      if (txt && fs.existsSync(txt)) out.push(txt);
    }
    log('pasteFiles', JSON.stringify(out).slice(0, 300));
    return out;
  });

  ipcMain.handle('pd:logDrop', async (e, m) => { log('renderer-drop', String(m).slice(0, 400)); return true; });

  ipcMain.handle('pd:openPath', async (e, target) => {
    try {
      const full = path.resolve(String(target || ''));
      const st = fs.statSync(full);
      const ext = path.extname(full).toLowerCase();
      if (st.isDirectory()) {
        const deck = loadDeck(full);
        await startDeck(deck);
        return { ok: true, kind: 'html', value: full, title: deck.title };
      }
      if (['.pptx', '.ppt', '.ppsx', '.pps', '.potx'].includes(ext)) {
        await startPpt(full);
        return { ok: true, kind: 'ppt', value: full };
      }
      if (ext === '.pdf') {
        await startPdf(full);
        return { ok: true, kind: 'html', value: full };
      }
      if (['.html', '.htm'].includes(ext)) {
        if (isSingleHtml(full)) {
          const deck = loadAnyDeck(full);
          await startDeck(full);
          return { ok: true, kind: 'html', value: full, title: deck.title, single: true };
        }
        const deck = loadDeck(path.dirname(full));
        await startDeck(deck);
        return { ok: true, kind: 'html', value: path.dirname(full), title: deck.title };
      }
      return { ok: false, error: '不支持的文件类型：' + (ext || '未知') };
    } catch (err) {
      return { ok: false, error: String(err && err.message || err) };
    }
  });
  ipcMain.handle('pd:openDeck', async (e, folder) => startDeck(folder));
  ipcMain.handle('pd:choosePdf', async () => {
    const r = await dialog.showOpenDialog(consoleWin, {
      title: uiText('选择 PDF 演示文件'), properties: ['openFile'], filters: [{ name: uiText('PDF 演示文件'), extensions: ['pdf'] }],
    });
    return r.canceled ? null : r.filePaths[0];
  });
  ipcMain.handle('pd:openPdf', async (e, file) => startPdf(file));
  ipcMain.handle('pd:exportPdf', async (e, file) => exportPptToPdf(file));
  ipcMain.handle('pd:stop', async () => { await stopShow(); return true; });

  ipcMain.handle('pd:next', async () => { await onNextKey(); return true; });
  ipcMain.handle('pd:prev', async () => { await onPrevKey(); return true; });
  ipcMain.handle('pd:pptNext', async () => { if (ppt) { await ppt.next(); } return true; });
  ipcMain.handle('pd:pptPrev', async () => { if (ppt) { await ppt.prev(); } return true; });
  ipcMain.handle('pd:pptGoto', async (e, i) => { if (ppt) { await ppt.goto(i); } return true; });
  ipcMain.handle('pd:htmlNext', async () => { nextHtml(); return true; });
  ipcMain.handle('pd:htmlPrev', async () => { prevHtml(); return true; });
  ipcMain.handle('pd:htmlGoto', async (e, i) => { goHtml(i); return true; });

  ipcMain.handle('pd:thumb', async (e, index) => {
    if (!ppt || !ppt.state.thumbs.length) return null;
    const f = ppt.state.thumbs[index - 1];
    if (!f) return null;
    try { return 'data:image/png;base64,' + fs.readFileSync(f).toString('base64'); } catch { return null; }
  });

  ipcMain.handle('pd:deckThumbs', async () => deckThumbs.slice());

  ipcMain.handle('pd:diagnostics', async () => {
    const rootDir = app.isPackaged ? process.resourcesPath : path.join(__dirname, '..', '..');
    const tail = (file, n) => {
      try {
        const lines = fs.readFileSync(file, 'utf8').trim().split(/\r?\n/);
        return { file, lines: lines.slice(-n) };
      } catch (e) {
        return { file, error: e.message };
      }
    };
    let session = null;
    try { session = currentSessionState(); } catch { }
    let procs = null;
    if (!agent || showBusy > 0) { procs = { skipped: 'Office integration is inactive or busy' }; } else {
      try { procs = await getAgent().call('pslist', {}, 8000); } catch (e) { procs = { error: e.message }; }
    }
    const payload = {
      procs,
      app: { version: app.getVersion(), electron: process.versions.electron, packaged: app.isPackaged },
      at: new Date().toISOString(),
      settings: settings.get(),
      layout,
      monitors: (displaysCache && displaysCache.monitors) || {},
      displays: (displaysCache && displaysCache.screens) || [],
      session: session ? { kind: session.kind, index: session.index, step: session.step, total: session.total } : null,
      pptIssue,
      mediaDir,
      logs: {
        boot: tail(app.isPackaged ? path.join(process.env.LOCALAPPDATA || process.env.TEMP || '.', 'PresenterDeck', 'boot.log') : path.join(__dirname, '..', '..', 'boot.log'), 120),
        app: tail(path.join(mediaDir, 'app.log'), 120),
        agent: tail(path.join(rootDir, 'native', 'agent-debug.log'), 120),
      },
    };
    const text = JSON.stringify(payload, null, 2);
    let file = '';
    try { file = path.join(mediaDir, 'diagnostics.json'); fs.writeFileSync(file, text); } catch { }
    let copied = false;
    try { clipboard.writeText(text); copied = true; } catch { }
    return { copied, file, text };
  });

  ipcMain.handle('pd:engines', async () => {
    try {
      const e = await getAgent().call('engines', { preferred: settings.get('pptEngine') || 'auto' }, 30000);
      return e;
    } catch (err) {
      return { engines: [], anyUsable: false, error: err.message };
    }
  });

  ipcMain.handle('pd:topologyReport', async () => {
    try {
      return await getSystemAgent().call('topology-report', {}, 30000);
    } catch (err) {
      return { error: err.message };
    }
  });

  ipcMain.handle('pd:pslist', async () => {
    let nodeView = '';
    try {
      const { execSync } = require('node:child_process');
      nodeView = execSync('tasklist /FI "IMAGENAME eq POWERPNT.EXE" /FO CSV /NH', { encoding: 'utf8', windowsHide: true });
    } catch (e) { nodeView = 'exec-error: ' + e.message; }
    try {
      const a = await getAgent().call('pslist', {}, 15000);
      return { agent: a, node: nodeView.trim(), ppid: process.pid };
    } catch (e) { return { error: e.message, node: nodeView.trim() }; }
  });

  ipcMain.handle('pd:attachPpt', async (_e, fileArg) => {
    const file = (typeof fileArg === 'string' && fileArg) || (pptIssue && pptIssue.file) || settings.get('lastPptFile');
    if (!file) return { ok: false, error: '没有可接入的 PowerPoint 文件' };
    const hint = (m) => String(m || '')
      .replace(/close extra windows and retry/i, '请关掉多余的 PowerPoint 窗口后重试')
      .replace(/no running presentation engine to attach to/i, '没检测到正在运行的 PowerPoint，请先打开文件后再点接入')
      .replace(/^timeout: attach$/i, 'PowerPoint 没有在 25 秒内响应（可能还被弹窗挡着）');
    try {
      const st = await startPpt(file, { attachOnly: true });
      log('ppt attached to the running instance');
      return { ok: true, session: st };
    } catch (e) {
      log('ppt attach failed', e.message);
      return { ok: false, error: hint(e.message) };
    }
  });

  ipcMain.handle('pd:dismissPptIssue', async () => {
    pptIssue = null;
    broadcast();
    return true;
  });

  ipcMain.handle('pd:swapScreens', async () => {
    const s = settings.get();
    const a = layout.audienceId, p = layout.presenterId;
    if (layout.singleScreen) {
      dialog.showMessageBoxSync(consoleWin, {
        type: 'info',
        title: uiText('只有一块屏'),
        message: uiText('单屏模式下没有两块屏可交换。'),
        detail: uiText('接上第二块显示器后点“刷新屏幕”，再使用“交换屏幕”。'),
      });
      return false;
    }
    if (a == null || p == null) return false;
    const next = swappedSettings(layout, s);
    settings.save({ audienceDisplay: next.audienceDisplay, presenterDisplay: next.presenterDisplay });
    computeLayout();
    moveAllToDisplays();
    broadcast();
    return true;
  });

  ipcMain.on('pd:pageClick', (e, pxy) => {
    if (!audienceWin || audienceWin.isDestroyed()) return;
    try { audienceWin.webContents.send('pd:click', pxy); } catch (err) { }
  });

  ipcMain.on('pd:pageDrag', (e, pxy) => {
    if (!audienceWin || audienceWin.isDestroyed()) return;
    try { audienceWin.webContents.send('pd:drag', pxy); } catch (err) { }
  });

  ipcMain.on('pd:ink', (e, m) => {
    if (!overlayWin || overlayWin.isDestroyed()) return;
    try { overlayWin.webContents.send('pd:ink', m); } catch (err) { }
  });

  ipcMain.handle('pd:overlay', async (e, mode) => {
    if (layout.singleScreen && html && ['ink','laser','clear'].includes(mode)) { setAudienceTool(mode); return true; }
    ensureOverlay(); setOverlayMode(mode); return true;
  });

  ipcMain.handle('pd:openPresenter', async () => {
    ensurePresenter();
    return true;
  });

  ipcMain.handle('pd:closePresenter', async () => {
    if (presenterWin && !presenterWin.isDestroyed()) presenterWin.close();
    presenterWin = null;
    return true;
  });

  ipcMain.handle('pd:focusAudience', async () => {
    if (audienceWin && !audienceWin.isDestroyed()) audienceWin.focus();
    return true;
  });

  ipcMain.handle('pd:openExternal', async (e, url) => { shell.openExternal(url); });

  ipcMain.handle('pd:presenterReady', async () => {
    broadcast();
    if (html) sendSlideToAudience();
    if (ppt && lastFrame && presenterWin && !presenterWin.isDestroyed()) {
      presenterWin.webContents.send('pd:frame', lastFrame);
    }
    if (ppt && ppt.state && ppt.state.running) {
      setTimeout(() => { try { ppt.maybeCapture(true); } catch (e) { } }, 400);
    }
    return true;
  });

  ipcMain.handle('pd:audienceReady', async () => {
    if (html) sendSlideToAudience();
    if (overlayWin) setOverlayMode('clear');
    return true;
  });

}

function ensureOverlay() {
  if (overlayWin && !overlayWin.isDestroyed()) return overlayWin;
  createOverlay(layout.audienceId);
  return overlayWin;
}

function moveAllToDisplays() {
  const ab = boundsOf(layout.audienceId);
  if (audienceWin && !audienceWin.isDestroyed() && ab) {
    audienceWin.setBounds(ab);
    audienceWin.setAlwaysOnTop(true, 'screen-saver');
    audienceWin.moveTop();
  }
  const pb = boundsOf(layout.presenterId);
  if (presenterWin && !presenterWin.isDestroyed()) {
    if (pb && !layout.singleScreen) {
      presenterWin.setFullScreen(false);
      presenterWin.setBounds(pb);
      presenterWin.setFullScreen(true);
    }
  }
  const ob = boundsOf(layout.audienceId);
  if (overlayWin && !overlayWin.isDestroyed() && ob) overlayWin.setBounds(ob);
  if (presenterWin && !presenterWin.isDestroyed() && !presenterWin.isVisible()) presenterWin.show();
  if (ppt && ppt.state.running && ab) ppt.moveShow(ab).catch(() => { });
}

function pickCliTarget() {
  const argv = process.argv.slice(1);
  for (const raw of argv) {
    if (!raw || raw.startsWith('-') || raw === '.') continue;
    const p = path.resolve(raw.replace(/^"|"$/g, ''));
    if (!fs.existsSync(p)) continue;
    if (/\.(pptx?|ppsx?|potx?|pdf)$/i.test(p)) return p;
    if (/\.html?$/i.test(p) && isSingleHtml(p)) return p;
    try {
      if (fs.statSync(p).isDirectory()) {
        if (fs.existsSync(path.join(p, 'deck.json')) || fs.existsSync(path.join(p, 'index.html'))) return p;
      }
    } catch (e) {}
  }
  return null;
}

/* ---------------- lifecycle ---------------- */

app.disableHardwareAcceleration();

/* ---------------- self test ----------------
   PresenterDeck.exe --selftest [demo.pptx]        -> writes selftest-report.json
   PresenterDeck.exe --selftest --selftest-ui ...  -> also shows a result dialog
   Lets a user verify the PowerPoint/WPS automation path on a normal desktop. */
const SELFTEST = process.argv.includes('--selftest');
const CHECK_DECK_IDX = process.argv.indexOf('--check-deck');
const CHECK_DECK = CHECK_DECK_IDX >= 0 ? (process.argv[CHECK_DECK_IDX + 1] || '') : null;

async function runDeckCheck(target) {
  const issues = [];
  const root = app.isPackaged ? process.resourcesPath : path.join(__dirname, '..', '..');
  let folder = target && target.trim() ? target : path.join(root, 'examples', 'product-launch');
  let deck = null;
  try {
    if (singleStore && fs.existsSync(folder) && fs.statSync(folder).isFile() && isSingleHtml(folder)) {
      const project = singleStore.ensure(folder);
      folder = project.workDir;
    }
    deck = loadDeck(folder);
  } catch (e) {
    issues.push({ level: 'error', code: 'load', message: String(e.message || e) });
  }
  if (deck) {
    if (deck.mode === 'pdf') {
      if (!deck.pdfFile || !fs.existsSync(deck.pdfFile)) issues.push({ level: 'error', code: 'pdf', message: 'PDF 不存在: ' + deck.pdfFile });
    } else {
      if (!deck.slides.length) issues.push({ level: 'error', code: 'empty', message: '没有解析出任何页面' });
      if (!deck.title) issues.push({ level: 'warn', code: 'title', message: 'deck.title 为空，演讲者视图顶部会显示默认文字' });
      if (!(deck.width > 0) || !(deck.height > 0)) issues.push({ level: 'warn', code: 'size', message: 'deck.size 缺失或非法，按 1280x720 处理' });
      deck.slides.forEach((sl, i) => {
        const abs = path.join(deck.folder, sl.rel);
        if (!fs.existsSync(abs)) issues.push({ level: 'error', code: 'missing-file', page: i + 1, message: sl.rel });
      });
      const stepPages = deck.slides.filter((x) => x.steps > 0).length;
      const noted = deck.slides.filter((x) => (x.notes || '').trim()).length;
      if (!noted) issues.push({ level: 'warn', code: 'notes', message: '所有页面都没有备注，演讲者视图会一直是占位文字' });
      if (!stepPages) issues.push({ level: 'warn', code: 'steps', message: '没有任何分步页（steps），演示时只能整页翻' });
      const interactive = deck.slides.filter((x) => x.interactive).length;
      const fullscreen = deck.slides.filter((x) => x.fullscreen).length;
      var stats = { pages: deck.slides.length, steps: stepPages, noted, interactive, fullscreen };
    }
    if (deck.mode === 'pdf') var stats = { pages: deck.slides.length, mode: 'pdf' };
  }
  const report = {
    at: new Date().toISOString(),
    target: folder,
    mode: deck ? deck.mode : null,
    title: deck ? deck.title : null,
    stats: stats || null,
    ok: !issues.some((x) => x.level === 'error'),
    issues,
  };
  const out = path.join(mediaDir, 'check-report.json');
  try { fs.mkdirSync(mediaDir, { recursive: true }); } catch { }
  try { fs.writeFileSync(out, JSON.stringify(report, null, 2), 'utf8'); } catch { }
  log('deck check', report.ok ? 'ok' : 'failed', JSON.stringify(report.stats || {}), out);
  issues.slice(0, 12).forEach((it) => log('  issue', it.level, it.code, it.page ? ('p' + it.page) : '', it.message));
}

app.whenReady().then(async () => {
  if (!gotSingleLock) return;
  singleStore = new SingleStore(path.join(app.getPath('userData'), 'single-projects'));
  watchDisplays();
  ensureBuiltinDisplayBroker();
  try { startAssetServer(); } catch (e) { log('asset server failed', e.message); }
  registerIpc();
  createConsole();
  ensureScreensCache();
  computeLayout();
  getDisplays(true).then(() => { computeLayout(); broadcast(); }).catch(error => log('initial display query', error.message));
  if (CHECK_DECK !== null) {
    try { await runDeckCheck(CHECK_DECK); } catch (e) { log('deck check crashed', String(e && e.message || e)); }
    app.quit();
    return;
  }
  if (SELFTEST) {
    let exitCode = 1;
    try { const report = await require('./selftest').runSelfTest({ app, BrowserWindow, mediaDir, log }); exitCode = report.ok ? 0 : 1; } catch (e) { log('selftest crashed', String(e && e.message || e)); }
    app.exit(exitCode);
    return;
  }
  const target = pickCliTarget();
  if (target) {
    log('cli target', target);
    try {
      if (/\.(pptx?|ppsx?|potx?)$/i.test(target)) await startPpt(target);
      else if (/\.pdf$/i.test(target)) await startPdf(target);
      else await startDeck(target);
    } catch (e) {
      log('cli open failed', e && e.message);
    }
  }
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createConsole(); });
});

app.on('window-all-closed', () => {
  stopShow().finally(() => { if (agent) agent.stop(); if (systemAgent) systemAgent.stop(); app.quit(); });
});

process.on('exit', () => { stopBuiltinDisplayBroker(); if (agent) agent.stop(); if (systemAgent) systemAgent.stop(); });
