'use strict';
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

/**
 * PPT session: owns a presentation inside PowerPoint/WPS through the agent,
 * runs the real slideshow fullscreen on the audience display, and keeps the
 * presenter view fed (notes, thumbs, live frames).
 */
class PptSession extends EventEmitter {
  constructor({ agent, engine = 'auto', mediaDir }) {
    super();
    this.agent = agent;
    this.engine = engine;
    this.mediaDir = mediaDir; // temp dir for captures/thumbs
    this.state = {
      active: false,
      file: '',
      slides: 0,
      notes: [],
      thumbs: [],
      position: 1,
      running: false,
      startedAt: 0,
      paused: false,
      pausedAt: 0,
      state: 0,
    };
    this.timer = null;
    this.captureBusy = false;
    this.lastCapture = 0;
    this.lastPos = 0;
  }

  async open(file, opts = {}) {
    const r = opts.attachOnly
      ? await this.agent.call('attach', { path: file }, 60000)
      : await this.agent.call('open', { path: file, engine: this.engine }, 120000);
    this.state.file = file;
    this.state.slides = r.slides;
    this.state.notes = r.notes || [];
    this.state.thumbs = [];
    this.state.position = 1;
    this.state.active = true;
    this.state.engine = r.app || 'powerpoint';
    this.state.width = r.width;
    this.state.height = r.height;
    this.emit('state', this.publicState());
    // thumbnails in the background (never block the show)
    this._loadThumbs().catch(() => { });
    return this.state;
  }

  async _loadThumbs() {
    const dir = path.join(this.mediaDir, 'thumbs');
    const r = await this.agent.call('thumbs', { outDir: dir, width: 720, height: 405 }, 300000);
    this.state.thumbs = (r.files || []).filter((f) => f.ok).map((f) => f.file);
    this.emit('state', this.publicState());
  }

  async start(bounds) {
    const r = await this.agent.call('play', { bounds }, 90000);
    this.state.running = true;
    this.state.startedAt = Date.now();
    this.state.position = 1;
    this.state.showHwnd = r.hwnd;
    this.state.bounds = bounds;
    this.emit('state', this.publicState());
    this._startPolling();
    return r;
  }

  _startPolling() {
    this.stopPolling();
    this.timer = setInterval(async () => {
      if (!this.state.running) return;
      try {
        const s = await this.agent.call('status', {}, 8000);
        const changed = s.position !== this.lastPos;
        this.state.position = s.position || this.state.position;
        this.state.state = s.state;
        if (s.state === 0 || s.running === false) {
          this.state.running = false;
          this.stopPolling();
          this.emit('ended', {});
        }
        if (changed) {
          this.lastPos = s.position;
          this.emit('change', { index: s.position });
        }
        this.maybeCapture(changed);
      } catch (e) {
        this.emit('error', e);
      }
    }, 400);
  }

  maybeCapture(force) {
    const now = Date.now();
    if (this.captureBusy) return;
    if (!force && now - this.lastCapture < 1200) return;
    this.lastCapture = now;
    this.captureBusy = true;
    const out = path.join(this.mediaDir, 'live.png');
    this.agent.call('capture', { hwnd: this.state.showHwnd, path: out, maxWidth: 720 }, 8000)
      .then(() => {
        const buf = fs.readFileSync(out);
        this.emit('frame', { dataUrl: 'data:image/png;base64,' + buf.toString('base64'), at: Date.now() });
      })
      .catch(() => { })
      .finally(() => { this.captureBusy = false; });
  }

  async next() {
    const r = await this.agent.call('next', {}, 8000);
    if (r && r.position) { this.state.position = r.position; this.emit('change', { index: r.position }); this.maybeCapture(true); }
    return r;
  }

  async prev() {
    const r = await this.agent.call('prev', {}, 8000);
    if (r && r.position) { this.state.position = r.position; this.emit('change', { index: r.position }); this.maybeCapture(true); }
    return r;
  }

  async goto(index) {
    const r = await this.agent.call('goto', { index }, 8000);
    if (r && r.position) { this.state.position = r.position; this.emit('change', { index: r.position }); this.maybeCapture(true); }
    return r;
  }

  async moveShow(bounds) {
    return this.agent.call('moveshow', { bounds }, 20000);
  }

  async focusShow() {
    return this.agent.call('focus', { class: 'screenClass' }, 8000).catch(() => { });
  }

  stopPolling() {
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
  }

  async stop() {
    this.stopPolling();
    this.state.running = false;
    try { await this.agent.call('stop', {}, 15000); } catch { }
    this.emit('state', this.publicState());
  }

  async close() {
    await this.stop();
    try { await this.agent.call('close', {}, 30000); } catch { }
    this.state.active = false;
    this.emit('state', this.publicState());
  }

  ignoreNextKey() { /* PowerPoint itself also reacts to space; we always act through COM */ }

  publicState() {
    return {
      kind: 'ppt',
      active: this.state.active,
      file: this.state.file,
      slides: this.state.slides,
      position: this.state.position,
      notes: this.state.notes,
      thumbs: this.state.thumbs,
      running: this.state.running,
      startedAt: this.state.startedAt,
      engine: this.state.engine,
    };
  }
}

function defaultMediaDir() {
  // Some launch contexts (scheduled task / elevated shell) point TEMP at
  // C:\WINDOWS\TEMP which is not writable; try every plausible location.
  const { app } = require('electron');
  const candidates = [];
  const push = (p) => { if (p) candidates.push(p); };
  // prefer the app's own data dir; inherited TEMP may be a system dir or a synced path
  try { push(path.join(app.getPath('appData'), 'PresenterDeck', 'media')); } catch (e) {}
  try { push(path.join(app.getPath('userData'), 'media')); } catch (e) {}
  try {
    const local = process.env.LOCALAPPDATA || '';
    if (local && /^[\x20-\x7E]+$/.test(local)) push(path.join(local, 'PresenterDeck', 'media'));
  } catch (e) {}
  try { if (process.env.TEMP) push(path.join(process.env.TEMP, 'presenterdeck-media')); } catch (e) {}
  try { push(path.join(os.tmpdir(), 'presenterdeck-media')); } catch (e) {}
  for (const dir of candidates) {
    try {
      fs.mkdirSync(dir, { recursive: true });
      return dir;
    } catch (e) {}
  }
  throw new Error('presenterdeck: no writable media directory');
}

module.exports = { PptSession, defaultMediaDir };
