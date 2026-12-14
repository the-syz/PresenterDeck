'use strict';
// Reproduce the app's PPT flow through native/agent.ps1 and print every step.
const { spawn } = require('child_process');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const AGENT = path.join(ROOT, 'native', 'agent.ps1');
const FILE = path.join(ROOT, 'test', 'sample.pptx');

const ps = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', AGENT], {
  cwd: ROOT,
  windowsHide: true,
  stdio: ['pipe', 'pipe', 'pipe'],
});

let buf = '';
const pending = new Map();
let seq = 0;

function call(cmd, args, timeout = 150000) {
  const id = ++seq;
  return new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error('timeout ' + cmd)), timeout);
    pending.set(id, { res: (v) => { clearTimeout(t); res(v); }, rej: (e) => { clearTimeout(t); rej(e); } });
    ps.stdin.write(JSON.stringify({ id, cmd, args: args || {} }) + '\n');
  });
}

ps.stdout.on('data', (d) => {
  buf += d.toString('utf8');
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i).trim();
    buf = buf.slice(i + 1);
    if (!line) continue;
    let msg;
    try { msg = JSON.parse(line); } catch (e) { console.log('[stdout]', line); continue; }
    if (msg.id === 0) { console.log('ready', msg.result); continue; }
    const p = pending.get(msg.id);
    if (!p) { console.log('[orphan]', line); continue; }
    pending.delete(msg.id);
    if (msg.ok) p.res(msg.result); else p.rej(new Error(msg.error));
  }
});
ps.stderr.on('data', (d) => console.log('[agent]', d.toString('utf8').trim()));

(async () => {
  const t0 = Date.now();
  console.log('ping', await call('ping'));
  console.log('displays', JSON.stringify(await call('displays')));
  console.log('open ...');
  const opened = await call('open', { path: FILE });
  console.log('opened in', Date.now() - t0, 'ms; slides =', opened.slides, 'notes =', opened.notes.length);
  const played = await call('play', { bounds: { x: 0, y: 0, width: 1280, height: 800 } });
  console.log('played', played.hwnd, played.rect);
  console.log('status', JSON.stringify(await call('status')));
  console.log('next', JSON.stringify(await call('next')));
  console.log('notes2', JSON.stringify(await call('notes', { index: 2 })));
  console.log('capture', JSON.stringify(await call('capture', { maxWidth: 640 })));
  console.log('stop', JSON.stringify(await call('stop')));
  console.log('close', JSON.stringify(await call('close')));
  ps.stdin.end();
  setTimeout(() => process.exit(0), 800);
})().catch((e) => { console.log('FAILED:', e.message); process.exit(1); });
