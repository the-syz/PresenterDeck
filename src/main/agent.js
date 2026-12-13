'use strict';
const { spawn } = require('node:child_process');
const net = require('node:net');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

/**
 * Client for native/agent.ps1 (JSON lines over a loopback TCP socket).
 *
 * The agent is started *detached* through WMI (Win32_Process.Create) instead of
 * as a direct child of Electron: Chromium gives its children a Job object with
 * UI restrictions, and Office refuses to build its automation model inside such
 * a job (PowerPoint then only shows an "a dialog is open" placeholder). WMI
 * creates the process outside the Electron job, in the same interactive
 * session, so COM works exactly like a normally started PowerPoint.
 */
const TASK_NAME = 'PresenterdeckAgent';

class Agent {
  constructor({ scriptPath, onLog }) {
    this.scriptPath = scriptPath;
    this.onLog = onLog || (() => {});
    this.socket = null;
    this.rbuf = '';
    this.pending = new Map();
    this.seq = 0;
    this.starting = null;
    this.portFile = path.join(path.dirname(scriptPath), 'agent.port');
    this.pidFile = path.join(path.dirname(scriptPath), 'agent.pid');
    this.dbgFile = path.join(path.dirname(scriptPath), 'agent-debug.log');
    this.taskScript = path.join(path.dirname(scriptPath), 'agent-task.ps1');
  }

  _registryPath() {
    // the app can inherit a stripped PATH (launched from a sandbox); Office COM activation needs the real one
    const out = [];
    const reg = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe');
    const queries = [
      ['HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment', 'Path'],
      ['HKCU\\Environment', 'Path'],
    ];
    for (const [key, name] of queries) {
      try {
        const r = require('node:child_process').spawnSync(reg, ['query', key, '/v', name], { encoding: 'utf8', windowsHide: true });
        const m = /REG_(?:EXPAND_)?SZ\s+(.*)/.exec(r.stdout || '');
        if (m && m[1]) out.push(String(m[1]).trim());
      } catch { }
    }
    return out;
  }

  _env() {
    const e = { ...process.env };
    const root = e.SystemRoot || e.windir || 'C:\\Windows';
    e.SystemRoot = root;
    e.windir = root;
    const needFullPath = !e.PATH || !/Program Files/i.test(e.PATH);
    if (needFullPath) {
      const reg = this._registryPath().join(';');
      const base = [root + '\\System32', root, root + '\\System32\\Wbem', root + '\\System32\\WindowsPowerShell\\v1.0'].join(';');
      e.PATH = [reg, base, e.PATH || ''].filter(Boolean).join(';');
    }
    if (!e.ComSpec) e.ComSpec = root + '\\System32\\cmd.exe';
    if (!e.PATHEXT) e.PATHEXT = '.COM;.EXE;.BAT;.CMD';
    this.onLog('child env SystemRoot=' + e.SystemRoot + ' TEMP=' + e.TEMP + ' PATH=' + String(e.PATH || '').slice(0, 120));
    return e;
  }

  _powershell() {
    return path.join(process.env.SystemRoot || 'C:\\Windows',
      'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  }

  _taskReady() {
    try {
      const r = require('node:child_process').spawnSync('schtasks', ['/query', '/tn', TASK_NAME], { windowsHide: true });
      return r.status === 0;
    } catch { return false; }
  }

  _lnkPath() { return path.join(path.dirname(this.scriptPath), 'agent-launch.lnk'); }

  _ensureShortcut() {
    const lnk = this._lnkPath();
    if (fs.existsSync(lnk)) return true;
    const ps = this._powershell();
    const mk = path.join(path.dirname(this.scriptPath), 'make-shortcut.ps1');
    const innerArgs = '-NoProfile -ExecutionPolicy Bypass -File "' + this.taskScript + '"';
    const r = require('node:child_process').spawnSync(ps, [
      '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', mk,
      '-Lnk', lnk, '-Target', ps, '-Args', innerArgs, '-WorkDir', path.dirname(this.scriptPath),
    ], { windowsHide: true });
    this.onLog('shortcut status=' + r.status + ' ' + ((r.stdout || '') + ' ' + (r.stderr || '')).toString().trim().slice(0, 200));
    return fs.existsSync(lnk);
  }

  start() {
    if (this.socket) return Promise.resolve();
    if (this.child) return Promise.resolve();
    if (this.starting) return this.starting;
    this.starting = (async () => {
      this.onLog('agent starting as stdio child');
      return this._startStdio();
    })().finally(() => { this.starting = null; });
    return this.starting;
  }

  _freePort() {
    return new Promise((resolve, reject) => {
      const srv = require('node:net').createServer();
      srv.unref();
      srv.on('error', reject);
      srv.listen(0, '127.0.0.1', () => {
        const p = srv.address().port;
        srv.close(() => resolve(p));
      });
    });
  }

  _connect(port, timeoutMs = 90000) {
    const net = require('node:net');
    const deadline = Date.now() + timeoutMs;
    let lastErr = null;
    const attempt = () => new Promise((resolve, reject) => {
      const s = net.connect(port, '127.0.0.1', () => { s.setTimeout(0); resolve(s); });
      s.on('error', reject);
      s.setTimeout(3000, () => s.destroy(new Error('connect timeout')));
    });
    return (async () => {
      while (Date.now() < deadline) {
        try { return await attempt(); } catch (err) {
          lastErr = err;
          await new Promise((r) => setTimeout(r, 400));
        }
      }
      throw new Error('agent did not open port ' + port + ': ' + (lastErr && lastErr.message));
    })();
  }

  _onData(chunk) {
    this.rbuf += chunk;
    let nl;
    while ((nl = this.rbuf.indexOf('\n')) >= 0) {
      const line = this.rbuf.slice(0, nl).trim();
      this.rbuf = this.rbuf.slice(nl + 1);
      if (!line) continue;
      let msg;
      try { msg = JSON.parse(line); } catch { continue; }
      if (msg.id === 0) {
        if (this._readyResolve) { this._readyResolve(); this._readyResolve = null; this._readyReject = null; }
        continue;
      }
      const p = this.pending.get(msg.id);
      if (!p) continue;
      this.pending.delete(msg.id);
      if (msg.ok) p.resolve(msg.result);
      else {
        const e = new Error((msg.error && (msg.error.message || msg.error)) || 'agent error');
        e.agentError = msg.error;
        p.reject(e);
      }
    }
  }

  _onClose(reason) {
    this.onLog('agent ' + reason);
    if (this._readyReject) { this._readyReject(new Error(reason)); this._readyResolve = null; this._readyReject = null; }
    for (const [, p] of this.pending) p.reject(new Error(reason));
    this.pending.clear();
    this.socket = null;
  }

  _startStdio() {
    return new Promise((resolve, reject) => {
      const child = require('node:child_process').spawn(
        this._powershell(),
        ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', this.scriptPath],
        { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, env: this._env() },
      );
      this.child = child;
      const rl = require('node:readline').createInterface({ input: child.stdout });
      let booted = false;
      let errBuf = '';
      rl.on('line', (line) => {
        let msg;
        try { msg = JSON.parse(line); } catch { return; }
        if (msg.id === 0) { booted = true; resolve(); return; }
        const p = this.pending.get(msg.id);
        if (!p) return;
        this.pending.delete(msg.id);
        if (msg.ok) p.resolve(msg.result);
        else {
          const e = new Error((msg.error && (msg.error.message || msg.error)) || 'agent error');
          e.agentError = msg.error;
          p.reject(e);
        }
      });
      child.stderr.on('data', (d) => {
        errBuf = (errBuf + d.toString()).slice(-4000);
        this.onLog('stderr: ' + d.toString().trim());
      });
      child.on('exit', (code) => {
        this.onLog('agent exited code=' + code + ' ' + errBuf.split('\n').slice(-4).join(' | '));
        if (this._readyReject) { this._readyReject(new Error('agent exited ' + code)); this._readyReject = null; this._readyResolve = null; }
        for (const [, p] of this.pending) p.reject(new Error('agent exited'));
        this.pending.clear();
        this.child = null;
        this.starting = null;
        if (!booted) reject(new Error('agent failed to start: ' + errBuf.slice(-800)));
      });
      child.on('error', (err) => reject(err));
    });
  }

  async call(cmd, args = {}, timeout = 45000) {
    await this.start();
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('timeout: ' + cmd));
      }, timeout);
      this.pending.set(id, {
        resolve: (r) => { clearTimeout(t); resolve(r); },
        reject: (err) => { clearTimeout(t); reject(err); },
      });
      try {
        const payload = JSON.stringify({ id, cmd, args }) + '\n';
        if (this.socket) this.socket.write(payload);
        else this.child.stdin.write(payload);
      } catch (err) {
        clearTimeout(t);
        this.pending.delete(id);
        reject(err);
      }
    });
  }

  stop() {
    try {
      const pid = parseInt(fs.readFileSync(this.pidFile, 'utf8').trim(), 10);
      if (pid > 0) require('node:child_process').spawn('taskkill', ['/PID', String(pid), '/F', '/T'], { windowsHide: true, stdio: 'ignore' });
    } catch { }
    if (this.socket) { try { this.socket.destroy(); } catch { } this.socket = null; }
    if (this.child) {
      try { this.child.kill(); } catch { }
      this.child = null;
    }
    for (const [, p] of this.pending) p.reject(new Error('agent stopped'));
    this.pending.clear();
  }

  debugTail(n = 40) {
    try {
      return require('node:fs').readFileSync(this.dbgFile, 'utf8').split(/\r?\n/).slice(-n).join('\n');
    } catch { return '(no debug log)'; }
  }
}

module.exports = { Agent };
