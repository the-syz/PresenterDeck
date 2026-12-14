const { spawn } = require('node:child_process');
const readline = require('node:readline');
const path = require('node:path');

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
  const msg = JSON.parse(line);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  else console.log('EVT', line);
});
function call(cmd, args = {}) {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout ' + cmd)), 60000);
    pending.set(id, (m) => { clearTimeout(t); resolve(m); });
    child.stdin.write(JSON.stringify({ id, cmd, args }) + '\n');
  });
}
(async () => {
  try {
    const diag = await call('diag');
    console.log('DIAG', JSON.stringify(diag.result));
    const open = await call('open', { path: path.join(root, 'test', 'sample.pptx') });
    console.log('notesCount', open.result.notes.length);
    for (let i = 1; i <= 6; i++) {
      const n = await call('notes', { index: i });
      console.log('note' + i, JSON.stringify(n.result.text).slice(0, 80));
    }
    await call('close');
  } catch (e) {
    console.error('FAIL', e.message);
  } finally {
    child.kill();
    setTimeout(() => process.exit(0), 400);
  }
})();
