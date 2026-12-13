try {
  const p0 = require('node:path');
  const f0 = require('node:fs');
  const d0 = app && app.isPackaged ? p0.join(process.env.LOCALAPPDATA || process.env.TEMP || '.', 'PresenterDeck') : p0.join(__dirname, '..', '..');
  try { f0.mkdirSync(d0, { recursive: true }); } catch (e) { }
  f0.appendFileSync(p0.join(d0, 'boot.log'), new Date().toISOString() + ' loaded\n');
} catch (e) {}
'use strict';
const { app, BrowserWindow, ipcMain, dialog, screen, shell, clipboard } = require('electron');

// Chromium 的沙箱/GPU 初始化在某些受限令牌下会直接 abort（0x80000003，表现为"双击没反应"）。
// 演示工具只加载本地文件，不需要这个沙箱；显式关掉，保证普通双击也能启动。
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
const { loadDeck, loadPdfDeck, DeckServer } = require('./deck');
const { computeLayout: computeLayoutPure, swappedSettings } = require('./layout');
const { PptSession, defaultMediaDir } = require('./ppt');

const RENDERER = path.join(__dirname, '..', 'renderer');
const AGENT_SCRIPT = app.isPackaged
  ? path.join(process.resourcesPath, 'native', 'agent.ps1')
  : path.join(__dirname, '..', '..', 'native', 'agent.ps1');

let consoleWin = null;
let audienceWin = null;
let presenterWin = null;
let replacingPresenter = null;
let overlayWin = null;
let overlayMode = 'clear';

let agent = null;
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
  assetServer.listen(0, '127.0.0.1', () => {
    const p = assetServer.address().port;
    assetBase = 'http://127.0.0.1:' + p;
    log('asset server on', assetBase);
  });
  return assetBase;
}

let deckThumbs = [];
let hostInfo = null;
let thumbWin = null;
let html = null;
let pptIssue = null; // { file, blocked, dialogTitle, message, at }
let displaySwitched = false; // we changed the topology for this show; only then restore
let preSwitchMode = null;    // 切换前是 clone / internal，结束放映时按它还原
let showBusy = 0; // while a long agent command runs, skip background polls
let stopping = false; // guard: windows closing during stopShow must not re-enter stopShow

let mirrorNotice = null;
let quickScreens = function () { try { return screen.getAllDisplays().length; } catch { return 0; } };
let displaysCache = null;
let displaysCacheAt = 0;
let layout = { audienceId: null, presenterId: null, singleScreen: true };
let displayBusy = false;
let displayBusyMsg = '';

const mediaDir = (() => {
  try { return defaultMediaDir(); }
  catch (e) {
    const fallback = path.join(app.getPath('userData'), 'media');
    fs.mkdirSync(fallback, { recursive: true });
    return fallback;
  }
})();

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

if (!dirWritable(app.getPath('userData'))) {
  const alt = path.join(process.env.LOCALAPPDATA || require('node:os').tmpdir(), 'PresenterDeck-profile');
  try {
    fs.mkdirSync(alt, { recursive: true });
    app.setPath('userData', alt);
    try { fs.appendFileSync(path.join(alt, 'profile-fallback.log'), new Date().toISOString() + ' userData was not writable, using ' + alt + '\n'); } catch (e) { }
  } catch (err) { }
}

let gotSingleLock = false;
for (let i = 0; i < 3 && !gotSingleLock; i++) gotSingleLock = app.requestSingleInstanceLock();
if (!gotSingleLock) {
  // A stale mutex (crashed or elevated previous run) must not make the app look broken:
  // just start anyway, the worst case is two windows.
  log('single-instance lock not acquired, continuing anyway');
  gotSingleLock = true;
}
if (false) {
} else {
  app.on('second-instance', () => {
    if (consoleWin) {
      if (consoleWin.isMinimized()) consoleWin.restore();
      consoleWin.show();
      consoleWin.focus();
    }
  });
}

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
  try {
    const r = await getAgent().call('displays', {}, 15000);
    monitors = {
      monitorCount: r.monitorCount || screens.length,
      screenCount: r.screenCount || screens.length,
      mirrored: !!r.mirrored,
      connectedCount: r.connectedCount || 0,
      activeDevice: r.activeDevice || '',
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
  refreshMirrorNotice();
  return layout;
}

// 由当前 displays/layout 推出“是否处于复制/单桌面”的提示状态（不弹窗、不阻塞）
function refreshMirrorNotice() {
  // 用户要求：镜像时直接自动切扩展，不再挂黄色提示条
  mirrorNotice = null;
}

function boundsOf(id) {
  const d = (displaysCache.screens || []).find((x) => x.id === id);
  return d ? { x: d.x, y: d.y, width: d.width, height: d.height } : null;
}

function publicState() {
  const host = hostInfo;
  return {
    host,
    displays: (displaysCache && displaysCache.screens) || [],
    monitors: (displaysCache && displaysCache.monitors) || {},
    layout,
    settings: settings.get(),
    session: currentSessionState(),
    pptIssue,
    displayBusy,
    displayBusyMsg,
    mirrorNotice,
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
        folder: html.deck.folder,
      },
      index: html.index,
      step: html.step,
      total: html.deck.slides.length,
      ended: !!html.ended,
    };
  }
  return null;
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
    if (input.type !== 'keyDown') return;
    if (input.control || input.alt || input.meta) return;
    const k = input.key;
    const lower = String(k || '').toLowerCase();
    // same mapping as PowerPoint's slide-show presenter view
    if (k === 'ArrowRight' || k === 'ArrowDown' || k === 'PageDown' || k === ' ' || k === 'Enter' || lower === 'n') {
      event.preventDefault(); onNextKey(); return;
    }
    if (k === 'ArrowLeft' || k === 'ArrowUp' || k === 'PageUp' || k === 'Backspace' || lower === 'p') {
      event.preventDefault(); onPrevKey(); return;
    }
    if (lower === 'b') { event.preventDefault(); toggleBlank('black'); return; }
    if (lower === 'w') { event.preventDefault(); toggleBlank('white'); return; }
    if (k === 'Escape') { event.preventDefault(); stopShow().catch(() => { }); return; }
    if (k === 'F5') { event.preventDefault(); broadcast(); }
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
    title: 'PresenterDeck — 演讲者视图',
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

/* ---------------- ppt flow ---------------- */

function bindPptEvents() {
  ppt.on('state', () => broadcast());
  ppt.on('change', (c) => { broadcast(); if (c && c.index != null) highlightBroadcast(c.index); });
  ppt.on('frame', (f) => {
    lastFrame = f;
    if (presenterWin && !presenterWin.isDestroyed()) presenterWin.webContents.send('pd:frame', f);
    if (consoleWin && !consoleWin.isDestroyed()) consoleWin.webContents.send('pd:frame', f);
  });
  ppt.on('ended', () => { broadcast(); });
  ppt.on('error', (e) => log('ppt error', e.message));
}

async function beginPptShow(file) {
  log('beginPptShow', file, 'ppt?', !!ppt);
  settings.save({ lastPptFile: file, lastSourceKind: 'ppt' });
  await layoutShow();
  const b = boundsOf(layout.audienceId);
  log('beginPptShow bounds', JSON.stringify(b), 'ppt?', !!ppt);
  await ppt.start(b);
  bindPptEvents();
  ensurePresenter(true);
  broadcast();
  return ppt.publicState();
}

async function detectPptBlocked() {
  try {
    const raw = await getAgent().call('windows', {}, 10000);
    const all = raw && Array.isArray(raw.windows) ? raw.windows : (Array.isArray(raw) ? raw : []);
    const blocked = all.find((w) => w && /NUIDialog/i.test(String(w.cls || '')));
    log('ppt windows', all.length, blocked ? ('blocked=' + (blocked.title || 'NUIDialog')) : 'no dialog');
    return blocked || null;
  } catch (e) {
    log('ppt windows failed', e.message);
    return null;
  }
}

async function startPpt(file, opts = {}) {
  showBusy++;
  try {
    return await startPptInner(file, opts);
  } finally {
    showBusy--;
  }
}

async function startPptInner(file, opts = {}) {
  await getDisplays(true).catch(() => { });
  if (!opts.attachOnly && settings.get('pptLive') !== true) {
    const err = new Error('PPT_LIVE_DISABLED: PPT 真放映已暂停（实验功能，拉起 PowerPoint 很慢）');
    err.code = 'PPT_LIVE_DISABLED';
    throw err;
  }
  if (html) stopHtml();
  destroyShowWindows();
  if (ppt && ppt.state.active) await ppt.close();
  log('startPptInner new session for', file);
  ppt = new PptSession({ agent: getAgent(), engine: settings.get('pptEngine'), mediaDir });
  pptIssue = null;
  try {
    await ppt.open(file, opts.attachOnly ? { attachOnly: true } : {});
    log('startPptInner open ok, ppt?', !!ppt);
  } catch (e) {
    log('ppt open failed', e.message);
    const blocked = await detectPptBlocked();
    pptIssue = {
      file,
      blocked: !!blocked,
      dialogTitle: blocked ? String(blocked.title || '') : '',
      message: String(e.message || e).slice(0, 300),
      at: Date.now(),
    };
    broadcast();
    const saved = ppt;
    ppt = null;
    try { await saved.close(); } catch { }
    throw e;
  }
  return beginPptShow(file);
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
  try { sw = await switchDisplayModeRobust('extend'); } catch (e) { sw = { ok: false, error: String((e && e.message) || e) }; }
  const ok = !!(sw && sw.ok) || (() => { try { return screen.getAllDisplays().length >= 2; } catch { return false; } })();
  log('extend attempt', JSON.stringify({ ok, screens: sw && sw.screens, ms: Date.now() - t0, error: sw && sw.error }));
  setDisplayBusy(false);
  if (ok) { computeLayout(); mirrorNotice = null; }
  return { ok, sw };
}

async function ensureDisplayReady() {
  const screensNow = () => { try { return screen.getAllDisplays().length; } catch { return 0; } };
  // 快速路径：已经是扩展桌面，直接用
  if (screensNow() >= 2) {
    mirrorNotice = null;
    computeLayout();
    getDisplays(true).then(() => { computeLayout(); }).catch(() => { });
    return;
  }

  let d = null;
  const fresh = displaysCache && (Date.now() - displaysCacheAt) < 6000;
  if (fresh) d = displaysCache;
  else {
    d = await Promise.race([
      getDisplays(true).catch(() => null),
      new Promise((r) => setTimeout(() => r(displaysCache || null), 2500)),
    ]);
  }
  computeLayout();
  const mode = (layout && layout.mode) || 'single';
  if (mode === 'extend') { mirrorNotice = null; return; }

  const mon = (d && d.monitors) || {};
  const connected = Math.max(Number(mon.monitorCount || 0), Number(mon.connectedCount || 0));
  // 真的只有一块物理屏，就不折腾
  if (connected < 2 && mode !== 'clone') return;

  // 复制/单桌面：开始放映时自动切扩展，结束按 preSwitchMode 还原
  preSwitchMode = (mode === 'clone') ? 'clone' : 'internal';
  log('auto extend from', mode, 'pre=' + preSwitchMode);
  const rs = await attemptExtendSwitch();
  if (rs.ok && screensNow() >= 2) {
    displaySwitched = true;
    computeLayout();
    return;
  }
  preSwitchMode = null;
  try {
    await dialog.showMessageBox(consoleWin, {
      type: 'warning',
      title: '没能自动切到“扩展”',
      message: 'Windows 这次没有把画面切到扩展模式，本次按单屏播放。',
      detail: '手动按 Win+P 选“扩展”，回来点“刷新屏幕”，再重新开始放映即可。\n'
        + '（这台机器上自动切换需要以普通桌面权限运行：请从资源管理器双击 dist\\启动 PresenterDeck.cmd 启动。）',
      buttons: ['知道了'],
      defaultId: 0,
    });
  } catch { }
}


/* ---- 显示切换：交给“桌面会话”里的普通进程去做 ----
 * Electron 的渲染/agent 子进程会被放进 Chromium 的 Job 对象，带 UI 限制；
 * 这种进程调用 SetDisplayConfig 会拿到 ERROR_ACCESS_DENIED(5)。
 * 通过 explorer 启动一个 .lnk（外面再包一层 cmd）就能拿到正常令牌，实测可切。*/
function nativeDirPath() {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'native')
    : path.join(__dirname, '..', '..', 'native');
}

function switchTempDir() {
  const os = require('os');
  const dir = path.join(os.tmpdir(), 'presenterdeck-switch');
  try { fs.mkdirSync(dir, { recursive: true }); } catch { }
  return dir;
}

async function switchDisplayViaDesktop(mode) {
  const dir = nativeDirPath();
  const ps1 = path.join(dir, 'switch-once.ps1');
  if (!fs.existsSync(ps1)) return { ok: false, error: 'switch-once.ps1 missing' };
  const work = switchTempDir();
  const reqFile = path.join(work, 'req.json');
  const outFile = path.join(work, 'out.json');
  const launch = path.join(work, 'launch.ps1');
  try { fs.unlinkSync(outFile); } catch { }
  fs.writeFileSync(reqFile, JSON.stringify({ mode }), 'utf8');

  const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";
  const inner = 'powershell -NoProfile -ExecutionPolicy Bypass -File ' + q(ps1) + ' ' + q(reqFile) + ' ' + q(outFile);
  // WMI 创建进程：新进程的父是 WmiPrvSE，不在 Electron 的 Job 里，才能拿到改显示拓扑的权限
  const body = [
    '$ErrorActionPreference = "Stop"',
    'try {',
    '  $r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = ' + q(inner) + ' }',
    '  if ($r.ReturnValue -ne 0) { throw "wmi rc=" + $r.ReturnValue }',
    '} catch {',
    '  try {',
    '    $lnk = ' + q(path.join(work, 'run.lnk')) ,
    '    $sh = New-Object -ComObject WScript.Shell',
    '    $lnkObj = $sh.CreateShortcut($lnk)',
    '    $lnkObj.TargetPath = ' + q(path.join(dir, 'switch-once.cmd')),
    '    $lnkObj.Arguments = ' + q(reqFile + ' ' + outFile),
    '    $lnkObj.WorkingDirectory = ' + q(dir),
    '    $lnkObj.Save()',
    '    Start-Process -FilePath $lnk',
    '  } catch { }',
    '}',
  ].join('\n');
  fs.writeFileSync(launch, body, 'utf8');
  const ps = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  try {
    require('child_process').spawnSync(ps, ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', launch], { windowsHide: true, timeout: 5000 });
  } catch { }

  const deadline = Date.now() + 7000;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 120));
    if (fs.existsSync(outFile)) {
      try {
        const r = JSON.parse(fs.readFileSync(outFile, 'utf8').replace(/^\uFEFF/, ''));
        if (r && typeof r === 'object') return r;
      } catch { }
    }
  }
  return { ok: false, error: 'timeout waiting for switch result' };
}

// 兜底：一次性计划任务。任务由 Task Scheduler 在桌面会话里拉起 cmd，
// 既不在 Electron 的 Job 里，也不需要管理员权限（当前用户、只跑一次、跑完就删）。
function switchViaTask(mode) {
  return new Promise((resolve) => {
    const dir = nativeDirPath();
    const cmd = path.join(dir, 'switch-once.cmd');
    if (!fs.existsSync(cmd)) return resolve({ ok: false, error: 'switch-once.cmd missing' });
    const work = switchTempDir();
    const reqFile = path.join(work, 'req.json');
    const outFile = path.join(work, 'out.json');
    const runBat = path.join(work, 'run.bat');
    const name = 'PresenterDeckSwitch';
    const cp = require('child_process');
    try { fs.unlinkSync(outFile); } catch { }
    fs.writeFileSync(reqFile, JSON.stringify({ mode }), 'utf8');
    fs.writeFileSync(runBat, '@echo off\r\n"' + cmd + '" "' + reqFile + '" "' + outFile + '"\r\n', 'utf8');
    const args = [
      '/create', '/tn', name, '/tr', runBat, '/sc', 'once', '/st', '00:00', '/f',
    ];
    const quiet = () => { try { cp.spawnSync('schtasks', ['/delete', '/tn', name, '/f'], { windowsHide: true, timeout: 4000 }); } catch (e) { } };
    try {
      quiet();
      cp.spawnSync('schtasks', args, { windowsHide: true, timeout: 8000 });
      cp.spawnSync('schtasks', ['/run', '/tn', name], { windowsHide: true, timeout: 8000 });
    } catch (e) { }
    const t0 = Date.now();
    const tick = () => {
      if (fs.existsSync(outFile)) {
        try {
          const r = JSON.parse(fs.readFileSync(outFile, 'utf8').replace(/^\uFEFF/, ''));
          if (r && typeof r === 'object') { quiet(); return resolve(r); }
        } catch { }
      }
      if (Date.now() - t0 > 8000) { quiet(); return resolve({ ok: false, error: 'task timeout' }); }
      setTimeout(tick, 150);
    };
    tick();
  });
}

async function ensureDisplayReady() {
  const quickScreens = () => {
    try { return screen.getAllDisplays().length; } catch { return 0; }
  };
  // 快速路径：Screen API 是毫秒级的，已经是扩展桌面就直接用，不打扰用户
  if (quickScreens() >= 2) {
    mirrorNotice = null;
    computeLayout();
    getDisplays(true).then(() => { computeLayout(); }).catch(() => { });
    return;
  }

  let d = null;
  const fresh = displaysCache && (Date.now() - displaysCacheAt) < 6000;
  if (fresh) d = displaysCache;
  else {
    d = await Promise.race([
      getDisplays(true).catch(() => null),
      new Promise((r) => setTimeout(() => r(displaysCache || null), 2500)),
    ]);
  }
  computeLayout();
  const mode = (layout && layout.mode) || 'single';
  if (mode === 'extend') { mirrorNotice = null; return; }

  const connected = (d && d.monitors)
    ? Math.max(Number(d.monitors.connectedCount || 0), Number(d.monitors.monitorCount || 0), Number(d.monitors.activeCount || 0))
    : 0;
  const cloneNow = mode === 'clone';
  if (connected < 2 && !cloneNow) return;
  mirrorNotice = { mode, connected, policy: settings.get('mirrorPolicy') };
  broadcast();

  // 用户要求：镜像 / 单桌面时直接自动切“扩展”，不再弹任何问询框。
  // 失败也不弹模态框，只在控制台顶部留一条可点的提示条。
  preSwitchMode = cloneNow ? 'clone' : 'internal';
  log('auto extend from', mode, 'connected=' + connected, 'pre=' + preSwitchMode);
  const rs = await attemptExtendSwitch();
  if (rs.ok) {
    displaySwitched = true;
    computeLayout();
    getDisplays(true).then(() => { computeLayout(); }).catch(() => { });
    return;
  }
  preSwitchMode = null;
  mirrorNotice = { mode, connected, policy: settings.get('mirrorPolicy'), failed: true };
  log('auto extend failed', JSON.stringify(rs.sw || {}));
  broadcast();

}


/* ---- 显示切换：交给“桌面会话”里的普通进程去做 ----
 * Electron 的渲染/agent 子进程会被放进 Chromium 的 Job 对象，带 UI 限制；
 * 这种进程调用 SetDisplayConfig 会拿到 ERROR_ACCESS_DENIED(5)。
 * 通过 explorer 启动一个 .lnk（外面再包一层 cmd）就能拿到正常令牌，实测可切。*/
function nativeDirPath() {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'native')
    : path.join(__dirname, '..', '..', 'native');
}

function switchTempDir() {
  const os = require('os');
  const dir = path.join(os.tmpdir(), 'presenterdeck-switch');
  try { fs.mkdirSync(dir, { recursive: true }); } catch { }
  return dir;
}

async function switchDisplayViaDesktop(mode) {
  const dir = nativeDirPath();
  const ps1 = path.join(dir, 'switch-once.ps1');
  if (!fs.existsSync(ps1)) return { ok: false, error: 'switch-once.ps1 missing' };
  const work = switchTempDir();
  const reqFile = path.join(work, 'req.json');
  const outFile = path.join(work, 'out.json');
  const launch = path.join(work, 'launch.ps1');
  try { fs.unlinkSync(outFile); } catch { }
  fs.writeFileSync(reqFile, JSON.stringify({ mode }), 'utf8');

  const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";
  const inner = 'powershell -NoProfile -ExecutionPolicy Bypass -File ' + q(ps1) + ' ' + q(reqFile) + ' ' + q(outFile);
  // WMI 创建进程：新进程的父是 WmiPrvSE，不在 Electron 的 Job 里，才能拿到改显示拓扑的权限
  const body = [
    '$ErrorActionPreference = "Stop"',
    'try {',
    '  $r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = ' + q(inner) + ' }',
    '  if ($r.ReturnValue -ne 0) { throw "wmi rc=" + $r.ReturnValue }',
    '} catch {',
    '  try {',
    '    $lnk = ' + q(path.join(work, 'run.lnk')) ,
    '    $sh = New-Object -ComObject WScript.Shell',
    '    $lnkObj = $sh.CreateShortcut($lnk)',
    '    $lnkObj.TargetPath = ' + q(path.join(dir, 'switch-once.cmd')),
    '    $lnkObj.Arguments = ' + q(reqFile + ' ' + outFile),
    '    $lnkObj.WorkingDirectory = ' + q(dir),
    '    $lnkObj.Save()',
    '    Start-Process -FilePath $lnk',
    '  } catch { }',
    '}',
  ].join('\n');
  fs.writeFileSync(launch, body, 'utf8');
  const ps = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  try {
    require('child_process').spawnSync(ps, ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', launch], { windowsHide: true, timeout: 5000 });
  } catch { }

  const deadline = Date.now() + 7000;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 120));
    if (fs.existsSync(outFile)) {
      try {
        const r = JSON.parse(fs.readFileSync(outFile, 'utf8').replace(/^\uFEFF/, ''));
        if (r && typeof r === 'object') return r;
      } catch { }
    }
  }
  return { ok: false, error: 'timeout waiting for switch result' };
}

function setDisplayBusy(busy, msg) {
  displayBusy = !!busy;
  displayBusyMsg = msg || '';
  broadcast();
}

/* ---------------- html flow ---------------- */

async function buildDeckThumbs(deck) {
  const all = (deck.slides || []).length;
  const total = Math.min(all, 72); // keep very long decks snappy; the rest stay clickable via page nav
  if (!all || !deckServer) return;
  deckThumbs = [];
  sendDeckThumbs(false);
  try {
    thumbWin = new BrowserWindow({
      show: false,
      width: deck.width || 1280,
      height: deck.height || 720,
      webPreferences: { offscreen: false, paintWhenInitiallyHidden: true, backgroundThrottling: false },
    });
    for (let i = 1; i <= total; i++) {
      if (!deckServer) break;
      const url = deckServer.slideUrl(i);
      if (!url) { deckThumbs.push(null); continue; }
      try {
        await thumbWin.loadURL(url);
        await new Promise((r) => setTimeout(r, deck.mode === 'pdf' ? 1100 : 450));
        const img = await thumbWin.webContents.capturePage();
        deckThumbs.push('data:image/png;base64,' + img.toPNG().toString('base64'));
      } catch (e) {
        deckThumbs.push(null);
      }
      sendDeckThumbs(i === total);
      const pw = presenterWin;
      if (!pw || pw.isDestroyed()) break;
    }
  } finally {
    try { if (thumbWin && !thumbWin.isDestroyed()) thumbWin.destroy(); } catch { }
    thumbWin = null;
    sendDeckThumbs(true);
    log('deck thumbs built', deckThumbs.filter(Boolean).length + '/' + total);
  }
}

function sendDeckThumbs(done) {
  if (!presenterWin || presenterWin.isDestroyed()) return;
  try {
    presenterWin.webContents.send('pd:deckThumbs', { list: deckThumbs.slice(), done: !!done });
  } catch { }
}

async function startDeck(folderOrDeck) {
  if (ppt && ppt.state.active) await ppt.close();
  stopHtml();
  destroyShowWindows();
  // re-read the topology: a cold start can still see the old (mirrored) layout
  await getDisplays(true).catch(() => { });
  const deck = typeof folderOrDeck === 'string' ? loadDeck(folderOrDeck) : folderOrDeck;
  deckServer = new DeckServer({ rendererDir: RENDERER });
  const base = await deckServer.start(deck);
  deckServer.baseUrl = base;
  html = { deck, index: 1, step: deck.slides[0] && deck.slides[0].steps ? 1 : 0, base };
  if (typeof folderOrDeck === 'string') settings.save({ lastDeckFolder: folderOrDeck, lastSourceKind: 'html' });
  else log('deck started', deck.mode, deck.title, 'pages=' + deck.slides.length);
  await layoutShow();
  createAudience(layout.audienceId, base + '/__pdeck/audience/viewer.html');
  ensurePresenter(true);
  broadcast();
  setTimeout(sendSlideToAudience, 700);
  deckThumbs = [];
  setTimeout(() => { buildDeckThumbs(deck).catch((e) => log('deck thumbs failed', String(e).slice(0, 160))); }, 1400);
  return currentSessionState();
}

async function startPdf(file) {
  const deck = loadPdfDeck(file);
  return startDeck(deck);
}

async function exportPptToPdf(file) {
  const { dialog } = require('electron');
  const defaultPath = path.join(path.dirname(file), path.basename(file, path.extname(file)) + '.pdf');
  const r = await dialog.showSaveDialog(consoleWin, {
    title: '导出 PDF 用于兼容模式播放',
    defaultPath,
    filters: [{ name: 'PDF', extensions: ['pdf'] }],
  });
  if (r.canceled || !r.filePath) return null;
  if (!ppt || !ppt.state.active) throw new Error('请先打开演示文稿');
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
    (async () => {
      let r = null;
      try { r = await switchDisplayModeRobust(target); } catch { }
      log('restore display', target, JSON.stringify({ ok: !!(r && r.ok), screens: r && r.screens, error: r && r.error }));
      try { computeLayout(); broadcast(); } catch { }
    })();
  }
  broadcast();
  } finally { stopping = false; }
}

/* ---------------- ipc ---------------- */

function registerIpc() {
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
    const rs = await attemptExtendSwitch();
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
    return settings.get();
  });

  ipcMain.handle('pd:choosePpt', async () => {
    const r = await dialog.showOpenDialog(consoleWin, {
      title: '选择演示文稿', properties: ['openFile'],
      filters: [{ name: 'PowerPoint / WPS 演示文稿', extensions: ['pptx', 'ppt', 'ppsx', 'pps', 'dps'] }],
    });
    return r.canceled ? null : r.filePaths[0];
  });

  ipcMain.handle('pd:chooseDeck', async () => {
    const r = await dialog.showOpenDialog(consoleWin, { title: '选择网页演示文件夹', properties: ['openDirectory'] });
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
        const r = await getAgent().call('clipfiles', {}, 15000);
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
      title: '选择 PDF 演示文件', properties: ['openFile'], filters: [{ name: 'PDF', extensions: ['pdf'] }],
    });
    return r.canceled ? null : r.filePaths[0];
  });
  ipcMain.handle('pd:openPdf', async (e, file) => startPdf(file));
  ipcMain.handle('pd:exportPdf', async (e, file) => exportPptToPdf(file));
  ipcMain.handle('pd:stop', async () => { await stopShow(); return true; });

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
    if (showBusy > 0) { procs = { skipped: 'a show is starting' }; } else {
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
      return await getAgent().call('topology-report', {}, 30000);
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
        title: '只有一块屏',
        message: '单屏模式下没有两块屏可交换。',
        detail: '接上第二块显示器后点“刷新屏幕”，再使用“交换屏幕”。',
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

  ipcMain.handle('pd:overlay', async (e, mode) => { ensureOverlay(); setOverlayMode(mode); return true; });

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

  ipcMain.handle('pd:revealState', async (e, _) => { return null; });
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

// A launcher may hand us a stripped PATH; Office COM (DCOM activation) needs the real one.
function healEnv() {
  const root = process.env.SystemRoot || 'C:\\Windows';
  if (process.env.PATH && /Program Files/i.test(process.env.PATH)) return;
  const parts = [];
  try {
    const { execFileSync } = require('node:child_process');
    const reg = require('node:path').join(root, 'System32', 'reg.exe');
    for (const [key, name] of [
      ['HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment', 'Path'],
      ['HKCU\\Environment', 'Path'],
    ]) {
      try {
        const out = execFileSync(reg, ['query', key, '/v', name], { encoding: 'utf8', windowsHide: true });
        const m = /REG_(?:EXPAND_)?SZ\s+(.*)/.exec(out || '');
        if (m && m[1]) parts.push(String(m[1]).trim());
      } catch { }
    }
  } catch { }
  parts.push([root + '\\System32', root, root + '\\System32\\Wbem', root + '\\System32\\WindowsPowerShell\\v1.0'].join(';'));
  if (process.env.PATH) parts.push(process.env.PATH);
  process.env.PATH = parts.filter(Boolean).join(';');
}
try { healEnv(); } catch { }

/* ---------------- self test ----------------
   PresenterDeck.exe --selftest [demo.pptx]        -> writes selftest-report.json
   PresenterDeck.exe --selftest --selftest-ui ...  -> also shows a result dialog
   Lets a user verify the PowerPoint/WPS automation path on a normal desktop. */
const SELFTEST = process.argv.includes('--selftest');
const SWITCH_DISPLAY = process.argv.includes('--switch-display');
const CHECK_DECK_IDX = process.argv.indexOf('--check-deck');
const CHECK_DECK = CHECK_DECK_IDX >= 0 ? (process.argv[CHECK_DECK_IDX + 1] || '') : null;

async function runDeckCheck(target) {
  const issues = [];
  const root = app.isPackaged ? process.resourcesPath : path.join(__dirname, '..', '..');
  const folder = target && target.trim() ? target : path.join(root, 'examples', 'product-launch');
  let deck = null;
  try {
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
      if (deck.slides.length > 72) issues.push({ level: 'warn', code: 'thumbs', message: '超过 72 页，缩略图只生成前 72 页' });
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

async function runSelfTest() {
  const ag = getAgent();
  const steps = [];
  const t0 = Date.now();
  const rec = (name, ok, info, msOverride) => {
    steps.push({ name, ok, ms: msOverride == null ? Date.now() - t0 : msOverride, info: info === undefined ? null : String(JSON.stringify(info)).slice(0, 600) });
    log('selftest', name, ok ? 'ok' : 'FAIL', String(JSON.stringify(info || {})).slice(0, 300));
  };
  let file = process.argv.find((a) => /\.(pptx?|ppsx?|potx?)$/i.test(a));
  if (!file) {
    const root = app.isPackaged ? process.resourcesPath : path.join(__dirname, '..', '..');
    file = path.join(root, 'examples', 'selftest', 'sample.pptx');
  }

  try {
    const d = await ag.call('displays', {}, 40000);
    rec('displays', true, { monitors: d.monitorCount, screens: d.screenCount, mirrored: d.mirrored, primary: d.primary });
  } catch (e) { rec('displays', false, String(e.message || e)); }

  let opened = false;
  try {
    const o = await ag.call('open', { path: file }, 120000);
    opened = true;
    rec('open', true, { engine: o.app, slides: o.slides, notes: (o.notes || []).length });
  } catch (e) {
    rec('open', false, String(e.message || e).slice(0, 500));
    try {
      const w = await ag.call('windows', {}, 20000);
      const list = (w.windows || []).filter((x) => /PowerPoint|screenClass|PPTFrame|Kwpp/i.test(String(x.cls || '') + ' ' + String(x.title || '')));
      rec('ppt-windows', list.length > 0, { count: list.length, windows: list.slice(0, 8) });
    } catch (e2) { rec('ppt-windows', false, String(e2.message || e2).slice(0, 300)); }
  }

  let hwnd = 0;
  if (opened) {
    try {
      const scr = (screen.getAllDisplays()[0] || {}).bounds || { x: 0, y: 0, width: 1280, height: 720 };
      const p = await ag.call('play', { bounds: scr, presenter: 'off' }, 90000);
      hwnd = p.hwnd;
      rec('play', true, { hwnd: p.hwnd, rect: p.rect });
    } catch (e) { rec('play', false, String(e.message || e).slice(0, 400)); }
  }

  if (hwnd) {
    try { const st = await ag.call('status', {}, 30000); rec('status', true, { state: st.state, position: st.position, total: st.total }); }
    catch (e) { rec('status', false, String(e.message || e)); }
    try { const n = await ag.call('next', {}, 30000); rec('next', true, n); }
    catch (e) { rec('next', false, String(e.message || e)); }
    try { const g = await ag.call('goto', { index: 3 }, 30000); rec('goto3', true, g); }
    catch (e) { rec('goto3', false, String(e.message || e)); }
    try {
      const c = await ag.call('capture', { hwnd, maxWidth: 640 }, 60000);
      rec('capture', !!(c && c.ok), { size: c && c.size });
    } catch (e) { rec('capture', false, String(e.message || e)); }
    try { await ag.call('stop', {}, 30000); rec('stop', true, null); }
    catch (e) { rec('stop', false, String(e.message || e)); }
  }
  if (opened) {
    try { await ag.call('close', {}, 30000); rec('close', true, null); }
    catch (e) { rec('close', false, String(e.message || e)); }
  }

  if (SWITCH_DISPLAY) {
    const before = await getDisplays(true).catch(() => null);
    try {
      const info = await getAgent().call('setdisplaymode', { mode: 'extend' }, 45000);
      await new Promise((r) => setTimeout(r, 3000));
      const after = await getDisplays(true);
      rec('display-switch', after.monitors.screenCount >= 1, { before: before && before.monitors, after: after.monitors, agent: info });
      if (before && before.monitors.mirrored) {
        await getAgent().call('setdisplaymode', { mode: 'restore' }, 45000).catch(() => { });
        rec('display-restore', true, { note: 'restored to previous mode' });
      }
    } catch (e) {
      rec('display-switch', false, String(e.message || e).slice(0, 300));
    }
  }

  if (process.argv.includes('--with-ink')) {
    try {
      ensureOverlay(layout.audienceId);
      setOverlayMode('ink');
      await new Promise((r) => setTimeout(r, 1200));
      const res = await overlayWin.webContents.executeJavaScript(`(function(){
        const c = document.querySelector('#ink');
        const cl = c.getContext('2d');
        cl.clearRect(0, 0, c.width, c.height);
        const mk = (t, x, y) => c.dispatchEvent(new PointerEvent(t, { clientX: x, clientY: y, bubbles: true, pointerId: 1, pointerType: 'mouse' }));
        mk('pointerdown', 80, 80); mk('pointermove', 200, 140); mk('pointermove', 320, 220); mk('pointerup', 320, 220);
        const d = cl.getImageData(0, 0, c.width, c.height).data;
        let n = 0;
        for (let i = 3; i < d.length; i += 4) if (d[i]) n++;
        return { mode: document.body.className, pixels: n, size: c.width + 'x' + c.height };
      })()`);
      rec('overlay-ink', res && res.pixels > 200, res);
      setOverlayMode('clear');
      await new Promise((r) => setTimeout(r, 400));
      const after = await overlayWin.webContents.executeJavaScript(`(function(){
        const c = document.querySelector('#ink'); const cl = c.getContext('2d');
        const d = cl.getImageData(0, 0, c.width, c.height).data;
        let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++;
        return { mode: document.body.className, pixels: n };
      })()`);
      rec('overlay-clear', after && after.pixels === 0, after);
    } catch (e) {
      rec('overlay-ink', false, String(e.message || e).slice(0, 300));
    }
  }

  if (process.argv.includes('--with-html')) {
    const root = app.isPackaged ? process.resourcesPath : path.join(__dirname, '..', '..');
    const folder = path.join(root, 'examples', 'product-launch');
    let srv = null;
    const tH = Date.now();
    try {
      const deck = loadDeck(folder);
      srv = new DeckServer({ rendererDir: RENDERER });
      const base = await srv.start(deck);
      const http = require('node:http');
      const get = (u) => new Promise((res, rej) => {
        http.get(u, (r) => { let n = 0; r.on('data', (c) => { n += c.length; }); r.on('end', () => res({ status: r.statusCode, bytes: n, type: String(r.headers['content-type'] || '') })); }).on('error', rej);
      });
      const dj = await get(base + '/__pdeck/deck.json');
      const s1 = await get(srv.slideUrl(1));
      rec('html-deck', dj.status === 200 && s1.status === 200, { slides: deck.slides.length, deckJson: dj, slide1: s1 }, Date.now() - tH);
      const w = new BrowserWindow({ show: false, width: 960, height: 540, webPreferences: { offscreen: false, paintWhenInitiallyHidden: true, backgroundThrottling: false } });
      let bytes = 0;
      try {
        await w.loadURL(srv.slideUrl(2));
        await new Promise((r) => setTimeout(r, 700));
        const img = await w.webContents.capturePage();
        bytes = img.toPNG().length;
      } finally { try { w.destroy(); } catch { } }
      rec('html-render', bytes > 4000, { pngBytes: bytes });
    } catch (e) {
      rec('html-deck', false, String(e.message || e).slice(0, 400));
    } finally {
      try { if (srv) srv.stop(); } catch { }
    }
  }

  const passed = steps.filter((x) => x.ok).length;
  const report = {
    at: new Date().toISOString(),
    electron: process.versions.electron,
    file,
    summary: passed + '/' + steps.length,
    ok: passed === steps.length,
    hint: passed === steps.length ? '' : '如果本机在受限沙箱/远程会话里运行，Office 无法写 TEMP/APPDATA 会导致 COM 空壳；请用正常桌面双击运行再自检。若仍失败，检查 PowerPoint「选项→加载项」是否有报错项。',
    steps,
  };
  const out = path.join(mediaDir, 'selftest-report.json');
  try { fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, JSON.stringify(report, null, 2)); } catch { }
  log('selftest report', out, report.summary);

  if (process.argv.includes('--selftest-ui')) {
    try {
      await dialog.showMessageBox({
        type: report.ok ? 'info' : 'warning',
        title: 'PresenterDeck 自检',
        message: report.ok ? '自检全部通过' : '自检有失败项（' + report.summary + '）',
        detail: steps.map((x) => (x.ok ? '✔ ' : '✘ ') + x.name + (x.ok ? '' : ' — ' + String(x.info).slice(0, 140))).join('\n') + '\n\n报告文件：' + out,
      });
    } catch { }
  }
  return report;
}

app.whenReady().then(async () => {
  watchDisplays();
  try { startAssetServer(); } catch (e) { log('asset server failed', e.message); }
  registerIpc();
  createConsole();
  // 预热：PowerShell agent 冷启动 ~2.8s、显示器枚举 ~1.5s，放到后台做，别让第一次点击等它们
  setTimeout(() => {
    try { getAgent().call('ping', {}, 8000).catch(() => { }); } catch { }
    try { getDisplays(true).catch(() => { }); } catch { }
  }, 400);

  await getDisplays(true);
  computeLayout();
  broadcast();
  log('boot', 'electron=' + process.versions.electron, 'argv=' + JSON.stringify(process.argv.slice(1)));
  setTimeout(async () => {
    try {
      const h = await getAgent().call('pslist', {}, 8000);
      hostInfo = {
        user: h.user || '',
        elevated: !!h.elevated,
        integrityLevel: h.integrityLevel || 'Unknown',
        integritySids: Array.isArray(h.integritySids) ? h.integritySids : [],
        powerpnt: h.namedCount || 0,
      };
      log('host', JSON.stringify(hostInfo));
      broadcast();
      if (hostInfo.elevated) {
        // an elevated run owns the profile folder; make it usable for later normal launches
        try {
          const dirs = [];
          try { dirs.push(app.getPath('userData')); } catch (e) { }
          try { dirs.push(require('node:path').join(process.env.LOCALAPPDATA || '', 'PresenterDeck')); } catch (e) { }
          try { dirs.push(require('node:path').dirname(defaultMediaDir())); } catch (e) { }
          const r = await getAgent().call('aclfix', { dirs }, 30000);
          log('aclfix', JSON.stringify(r && r.results ? r.results.map((x) => ({ dir: x.dir, ok: x.ok })) : r));
        } catch (err) { log('aclfix failed', String((err && err.message) || err)); }
      }
    } catch (err) {
      log('host info failed', String((err && err.message) || err));
    }
  }, 2500);
  if (CHECK_DECK !== null) {
    try { await runDeckCheck(CHECK_DECK); } catch (e) { log('deck check crashed', String(e && e.message || e)); }
    app.quit();
    return;
  }
  if (SELFTEST) {
    try { await runSelfTest(); } catch (e) { log('selftest crashed', String(e && e.message || e)); }
    app.quit();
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
  stopShow().finally(() => { if (agent) agent.stop(); app.quit(); });
});

process.on('exit', () => { if (agent) agent.stop(); });

// ===== 显示模式切换（最终实现）=====
// 只做一件事：调用 tools/switch.ps1 extend|clone。
// 为什么是它：SetDisplayConfig 直接调用被 ACCESS_DENIED，ShellExecuteEx/Start-Process/cmd start
// 都切不动；实测唯一稳定的是脚本里的 WScript.Shell.Run("DisplaySwitch.exe /extend", 1, true)。
function switchScriptPath() {
  const candidates = [];
  try {
    if (process.resourcesPath) candidates.push(path.join(process.resourcesPath, 'tools', 'switch.ps1'));
  } catch { }
  candidates.push(path.join(__dirname, '..', '..', 'tools', 'switch.ps1'));
  for (const c of candidates) { try { if (fs.existsSync(c)) return c; } catch { } }
  return candidates[candidates.length - 1];
}

async function switchDisplayMode(mode) {
  const ps1 = switchScriptPath();
  const t0 = Date.now();
  return new Promise((resolve) => {
    let out = '';
    let err = '';
    let child;
    try {
      child = require('child_process').spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ps1, mode], {
        windowsHide: true,
        env: spawnEnv(),
        env: process.env,
      });
    } catch (e) {
      resolve({ ok: false, mode, ms: Date.now() - t0, error: 'spawn: ' + ((e && e.message) || e) });
      return;
    }
    const timer = setTimeout(() => { try { child.kill(); } catch { } }, 25000);
    child.stdout.on('data', (d) => { out += d.toString(); });
    child.stderr.on('data', (d) => { err += d.toString(); });
    child.on('error', (e) => { clearTimeout(timer); resolve({ ok: false, mode, ms: Date.now() - t0, error: String(e && e.message || e) }); });
    child.on('close', () => {
      clearTimeout(timer);
      const line = out.split(/\r?\n/).filter((l) => l.trim().startsWith('{')).pop();
      let j = null;
      try { j = line ? JSON.parse(line) : null; } catch { j = null; }
      const ms = Date.now() - t0;
      if (j && typeof j.ok === 'boolean') { j.ms = ms; resolve(j); return; }
      resolve({ ok: false, mode, ms, error: (err || out || 'no output').trim().slice(0, 300) });
    });
  });
}

// 覆盖早前那几条走 SetDisplayConfig / WMI / 计划任务的实现（后定义者生效）
async function switchDisplayViaDesktop(mode) { return switchDisplayMode(mode); }
async function switchViaTask(mode) { return switchDisplayMode(mode); }

// Electron 的渲染/主进程在 Chromium 的 Job 里，直接 spawn 子进程时 DisplaySwitch 起不来
// （0xC0000142 / 切不动）。改成让 explorer.exe 去执行一个请求 .cmd——explorer 在 Job 外，
// 这是目前唯一在“程序内”也能切的方式。
async function switchViaExplorer(mode) {
  log('explorer switch start', mode, 'ps1=' + switchScriptPath());
  const os = require('os');
  const ps1 = switchScriptPath();
  let base = null;
  try { base = app.getPath('userData'); } catch { }
  if (!base) { try { base = mediaDir; } catch { } }
  if (!base) base = os.tmpdir();
  const cmdPath = path.join(base, 'pd-switch-' + mode + '.cmd');
  const body = '@echo off\r\npowershell -NoProfile -ExecutionPolicy Bypass -File "' + ps1 + '" ' + mode + '\r\n';
  try { fs.writeFileSync(cmdPath, body); log('explorer switch cmd', cmdPath); }
  catch (e) { log('explorer switch write failed', cmdPath, String((e && e.message) || e)); return { ok: false, mode, via: 'explorer', error: 'write cmd: ' + ((e && e.message) || e) }; }
  try {
    const c = require('child_process').spawn('explorer.exe', [cmdPath], { windowsHide: true, detached: true, stdio: 'ignore' });
    c.unref();
  } catch (e) { return { ok: false, error: 'explorer: ' + e.message }; }
  const t0 = Date.now();
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 250));
    let n = 0;
    try { n = screen.getAllDisplays().length; } catch { n = 0; }
    if (mode === 'extend' ? n >= 2 : n <= 1) {
      computeLayout();
      getDisplays(true).then(() => computeLayout()).catch(() => { });
      return { ok: true, mode, via: 'explorer', screens: n, ms: Date.now() - t0 };
    }
  }
  log('explorer switch timeout', mode, Date.now() - t0);
  return { ok: false, mode, via: 'explorer', ms: Date.now() - t0, error: 'explorer switch timed out' };
}

async function switchDisplayModeRobust(mode) {
  const rt = await switchViaTaskRun(mode);
  if (rt && rt.ok) return rt;
  let r = await switchDisplayMode(mode);
  if (r && r.ok) return r;
  const r2 = await switchViaExplorer(mode);
  return (r2 && r2.ok) ? r2 : (r || r2);
}

// —— 真正能在“程序内”生效的一条：预建两个计划任务，切的时候 schtasks /run ——
// 直接 spawn 出来的 DisplaySwitch 会 0xC0000142（Chromium Job 里没有交互桌面），
// 而计划任务由 Task Scheduler 服务拉起，不在这个 Job 里，实测能切（22:4x 验证 screens 1→2）。
function switchTaskName(mode) {
  return mode === 'extend' ? 'PresenterDeckSwitchExtend' : 'PresenterDeckSwitchClone';
}

function schtasksRun(args) {
  return new Promise((resolve) => {
    try {
      const c = require('child_process').spawn('schtasks.exe', args, { windowsHide: true, env: spawnEnv() });
      let out = '';
      c.stdout.on('data', (d) => { out += d; });
      c.stderr.on('data', (d) => { out += d; });
      c.on('error', () => resolve({ ok: false, out }));
      c.on('close', (code) => resolve({ ok: code === 0, out }));
    } catch (e) { resolve({ ok: false, out: String(e && e.message || e) }); }
  });
}

async function ensureSwitchTasks() {
  const ps1 = switchScriptPath();
  for (const mode of ['extend', 'clone']) {
    const tn = switchTaskName(mode);
    await schtasksRun(['/create', '/tn', tn, '/tr',
      'powershell -NoProfile -ExecutionPolicy Bypass -File "' + ps1 + '" ' + mode,
      '/sc', 'once', '/st', '00:00', '/f']);
  }
}

async function switchViaTaskRun(mode) {
  const t0 = Date.now();
  try { await ensureSwitchTasks(); } catch { }
  const r = await schtasksRun(['/run', '/tn', switchTaskName(mode)]);
  if (!r.ok) { log('schtasks run failed', mode, r.out.slice(0, 200)); return { ok: false, mode, via: 'task', ms: Date.now() - t0, error: r.out.slice(0, 200) }; }
  for (let i = 0; i < 60; i++) {
    await new Promise((res) => setTimeout(res, 250));
    let n = 0;
    try { n = screen.getAllDisplays().length; } catch { n = 0; }
    if (mode === 'extend' ? n >= 2 : n <= 1) {
      computeLayout();
      getDisplays(true).then(() => computeLayout()).catch(() => { });
      log('switch via task ok', mode, 'screens=' + n, 'ms=' + (Date.now() - t0));
      return { ok: true, mode, via: 'task', screens: n, ms: Date.now() - t0 };
    }
  }
  log('switch via task timeout', mode, Date.now() - t0);
  return { ok: false, mode, via: 'task', ms: Date.now() - t0, error: 'task switch timed out' };
}

// 我们的进程可能继承了不可写的 TEMP（例如 C:\WINDOWS\TEMP），schtasks/powershell 会因此报“找不到路径”
function spawnEnv() {
  const env = Object.assign({}, process.env);
  let t = null;
  try { t = app.getPath('userData'); } catch { }
  if (t) {
    try { fs.mkdirSync(path.join(t, 'temp'), { recursive: true }); } catch { }
    env.TEMP = path.join(t, 'temp');
    env.TMP = env.TEMP;
  }
  return env;
}
