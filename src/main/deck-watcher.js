'use strict';
/* Watch a deck folder for edits made by other programs (an AI assistant, an editor…).
 * fs.watch gives us low latency; a light mtime+size signature poll is the safety net.
 * The watcher only reports "something in the deck changed"; callers re-read the files
 * and decide whether the change is usable (an AI may be halfway through a write). */
const fs = require('node:fs');
const path = require('node:path');

const SKIP_DIRS = new Set(['.git', 'node_modules', '.presenterdeck-backups']);
const TEMP_RE = /(\.pd-[^\\/]*\.tmp|~$|\.tmp$|\.swp$|\.swx$|\.crdownload$|\.part$)/i;

class DeckWatcher {
  constructor(folder, { onChange, debounceMs = 180, pollMs = 1000 } = {}) {
    this.folder = folder;
    this.onChange = typeof onChange === 'function' ? onChange : () => { };
    this.debounceMs = debounceMs;
    this.pollMs = pollMs;
    this.last = '';
    this.pending = '';
    this.started = false;
    this.watcher = null;
    this.timer = null;
    this.debounce = null;
    this._tick = () => this.check();
    this._schedule = () => {
      if (!this.started) return;
      clearTimeout(this.debounce);
      this.debounce = setTimeout(() => this.check(), this.debounceMs);
      if (this.debounce.unref) this.debounce.unref();
    };
  }

  _walk(dir, rel, out) {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
    for (const d of entries) {
      const name = d.name;
      if (d.isDirectory()) {
        if (SKIP_DIRS.has(name) || name.startsWith('.')) continue;
        this._walk(path.join(dir, name), rel ? rel + '/' + name : name, out);
      } else if (d.isFile()) {
        if (TEMP_RE.test(name) || name === 'Thumbs.db' || name === 'desktop.ini') continue;
        try {
          const st = fs.statSync(path.join(dir, name));
          out.push((rel ? rel + '/' : '') + name + '|' + Math.round(st.mtimeMs) + '|' + st.size);
        } catch (e) { /* file vanished mid-scan */ }
      }
    }
  }

  snapshot() {
    const out = [];
    this._walk(this.folder, '', out);
    out.sort();
    return out.join('\n');
  }

  start() {
    if (this.started) return;
    this.started = true;
    this.last = this.snapshot();
    try {
      this.watcher = fs.watch(this.folder, { recursive: true, persistent: false }, this._schedule);
      this.watcher.on('error', () => { });
    } catch (e) {
      try {
        this.watcher = fs.watch(this.folder, { persistent: false }, this._schedule);
        this.watcher.on('error', () => { });
      } catch (e2) { this.watcher = null; }
    }
    this.timer = setInterval(this._tick, this.pollMs);
    if (this.timer.unref) this.timer.unref();
  }

  check() {
    if (!this.started) return false;
    const sig = this.snapshot();
    if (sig === this.last) return false;
    this.last = sig;
    try { this.onChange(); } catch (e) { }
    return true;
  }

  /** Take the current disk state as the new baseline (call after saving from the app itself). */
  sync() { this.last = this.snapshot(); }

  stop() {
    this.started = false;
    clearTimeout(this.debounce);
    clearInterval(this.timer);
    this.timer = null;
    try { if (this.watcher) this.watcher.close(); } catch (e) { }
    this.watcher = null;
  }
}

/** Watch one canonical file (the single .html). Polling survives atomic replace/rename. */
class SingleFileWatcher {
  constructor(file, { onChange, debounceMs = 220, pollMs = 500 } = {}) {
    this.file = file;
    this.onChange = typeof onChange === 'function' ? onChange : () => { };
    this.debounceMs = debounceMs;
    this.pollMs = pollMs;
    this.last = '';
    this.started = false;
    this.timer = null;
    this.debounce = null;
    this._sig = () => { try { const st = fs.statSync(this.file); return st.mtimeMs + '|' + st.size; } catch { return ''; } };
    this._tick = () => this.check();
  }
  start() {
    if (this.started) return;
    this.started = true;
    this.last = this._sig();
    this.timer = setInterval(this._tick, this.pollMs);
    if (this.timer.unref) this.timer.unref();
  }
  check() {
    if (!this.started) return false;
    const sig = this._sig();
    if (!sig || sig === this.last || sig === this.pending) return false;
    this.pending = sig;
    clearTimeout(this.debounce);
    this.debounce = setTimeout(() => {
      const attempt = this.pending;
      this.pending = '';
      try { this.onChange(); this.last = attempt; }
      catch (e) { /* keep old baseline so a partial write is retried on next poll */ }
    }, this.debounceMs);
    if (this.debounce.unref) this.debounce.unref();
    return true;
  }
  /** Baseline after our own atomic write, so it is not treated as external input. */
  sync() { this.last = this._sig(); this.pending = ''; clearTimeout(this.debounce); }
  stop() { this.started = false; clearTimeout(this.debounce); clearInterval(this.timer); this.timer = null; }
}

module.exports = { DeckWatcher, SingleFileWatcher };
