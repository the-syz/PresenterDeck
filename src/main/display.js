'use strict';
const path = require('node:path');
const { spawn } = require('node:child_process');

// One production entry point. Historical WMI/explorer/task experiments stay in archive.
function createDisplayService({ app, log = () => {}, refresh = async () => {} }) {
  let pending = null;
  async function run(mode) {
    if (!['extend', 'clone', 'internal', 'external'].includes(mode)) throw new Error('Unknown display mode: ' + mode);
    const script = app.isPackaged ? path.join(process.resourcesPath, 'tools', 'switch.ps1') : path.join(__dirname, '../../tools/switch.ps1');
    const temp = path.join(app.getPath('userData'), 'temp');
    require('node:fs').mkdirSync(temp, { recursive: true });
    const env = { ...process.env, TEMP: temp, TMP: temp };
    const exe = path.join(env.SystemRoot || 'C:\\Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe');
    const result = await new Promise(resolve => {
      let out = '', err = '', timedOut = false, settled = false;
      const child = spawn(exe, ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, mode], { windowsHide: true, env });
      const finish = value => { if (settled) return; settled = true; clearTimeout(timer); resolve(value); };
      const timer = setTimeout(() => { timedOut = true; child.kill(); finish({ ok: false, mode, error: '显示切换超时，请按 Win+P 选择扩展。' }); }, 8000);
      child.stdout.on('data', chunk => { out += chunk.toString('utf8'); });
      child.stderr.on('data', chunk => { err += chunk.toString('utf8'); });
      child.on('error', error => finish({ ok: false, mode, error: error.message }));
      child.on('close', code => {
        let parsed;
        try { parsed = JSON.parse(out.trim().split(/\r?\n/).filter(line => line.startsWith('{')).pop()); } catch {}
        finish(parsed ? { ...parsed, ok: code === 0 && parsed.ok === true } : { ok: false, mode, exitCode: code, error: timedOut ? '显示切换超时' : (err || '切换脚本没有返回结果').trim() });
      });
    });
    log('display switch', JSON.stringify(result));
    await refresh();
    return result;
  }
  return { switchMode(mode) {
    if (pending) return Promise.reject(new Error('显示模式正在切换，请稍候。'));
    pending = run(mode).finally(() => { pending = null; });
    return pending;
  } };
}
module.exports = { createDisplayService };
