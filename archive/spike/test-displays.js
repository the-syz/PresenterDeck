const { spawn } = require('node:child_process');
const readline = require('node:readline');
const path = require('node:path');
const root = path.join(__dirname, '..');
const child = spawn('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
  ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(root, 'native', 'agent.ps1')],
  { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
const rl = readline.createInterface({ input: child.stdout });
const pending = new Map();
let seq = 0;
child.stdout && rl.on('line', (line) => {
  let msg; try { msg = JSON.parse(line); } catch { return; }
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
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
    const before = Date.now();
    const d = await call('displays');
    console.log('ms=' + (Date.now() - before), JSON.stringify(d.result));
    const topo = await call('topology');
    console.log('topo', JSON.stringify(topo.result));
  } catch (e) { console.error('FAIL', e.message); }
  finally { child.kill(); setTimeout(() => process.exit(0), 300); }
})();
