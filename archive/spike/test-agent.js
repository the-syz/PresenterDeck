const { spawn } = require('node:child_process');
const readline = require('node:readline');
const path = require('node:path');
const fs = require('node:fs');

const root = path.join(__dirname, '..');
const ps = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
const child = spawn(ps, ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(root, 'native', 'agent.ps1')], {
  stdio: ['pipe', 'pipe', 'pipe'],
  windowsHide: true,
});

const rl = readline.createInterface({ input: child.stdout });
const pending = new Map();
let seq = 0;

child.stderr.on('data', (d) => process.stderr.write('[agent-err] ' + d.toString()));

rl.on('line', (line) => {
  let msg;
  try { msg = JSON.parse(line); } catch { console.log('RAW', line); return; }
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
  } else {
    console.log('EVT', JSON.stringify(msg));
  }
});

function call(cmd, args = {}) {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout ' + cmd)), 60000);
    pending.set(id, (m) => { clearTimeout(timer); resolve(m); });
    child.stdin.write(JSON.stringify({ id, cmd, args }) + '\n');
  });
}

(async () => {
  try {
    console.log('ping', JSON.stringify(await call('ping')));
    console.log('displays', JSON.stringify(await call('displays')));

    const deck = path.join(root, 'test', 'sample.pptx');
    const open = await call('open', { path: deck });
    console.log('open', JSON.stringify(open).slice(0, 1500));

    const play = await call('play', { bounds: { x: 0, y: 0, width: 1280, height: 800 } });
    console.log('play', JSON.stringify(play));

    console.log('status', JSON.stringify(await call('status')));
    console.log('next', JSON.stringify(await call('next')));
    console.log('goto4', JSON.stringify(await call('goto', { index: 4 })));
    console.log('notes1', JSON.stringify(await call('notes', { index: 1 })));
    console.log('notes2', JSON.stringify(await call('notes', { index: 2 })));

    const capPath = path.join(root, 'test', 'live.png');
    const cap = await call('capture', { hwnd: play.result.hwnd, path: capPath, maxWidth: 640 });
    console.log('capture', JSON.stringify(cap), fs.existsSync(capPath) ? fs.statSync(capPath).size : 'missing');

    const thumbs = await call('thumbs', { outDir: path.join(root, 'test', 'thumbs'), width: 640, height: 360 });
    console.log('thumbs', JSON.stringify(thumbs).slice(0, 600));

    const pdf = await call('pdf', { outPath: path.join(root, 'test', 'sample2.pdf') });
    console.log('pdf', JSON.stringify(pdf));

    console.log('stop', JSON.stringify(await call('stop')));
    console.log('close', JSON.stringify(await call('close')));
  } catch (e) {
    console.error('FAIL', e.message);
  } finally {
    child.kill();
    setTimeout(() => process.exit(0), 500);
  }
})();
