'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const root = path.join(__dirname, '..');
const packaged = process.argv.includes('--packaged');
const profile = path.join(root, packaged ? '.userdata-test-packaged' : '.userdata-test-source');
const temp = path.join(profile, 'temp');
fs.mkdirSync(temp, { recursive: true });
const reportFile = path.join(profile, 'media', process.argv.includes('--display-test') ? 'display-selftest-report.json' : 'selftest-report.json');
const started = Date.now();
const env = { ...process.env, TEMP: temp, TMP: temp };
delete env.ELECTRON_RUN_AS_NODE;
const exe = packaged ? path.join(root, 'dist/win-unpacked/PresenterDeck.exe') : require('electron');
const args = packaged ? [] : [root];
if (process.argv.includes('--display-test')) args.push('--display-test');
args.push('--selftest', '--no-sandbox', '--disable-gpu-sandbox', '--user-data-dir=' + profile);
const output = fs.openSync(path.join(profile, 'electron-launch.log'), 'w');
const brokerReady = path.join(temp, 'display-broker-' + process.pid + '.ready');
const brokerPortFile = path.join(temp, 'display-broker-' + process.pid + '.port');
const brokerToken = require('node:crypto').randomBytes(24).toString('hex');
let broker;
let appEnv = env;
if (process.argv.includes('--display-test')) {
  const powershell = path.join(env.SystemRoot || 'C:\\Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe');
  const brokerScript = packaged ? path.join(root, 'dist/display-broker.ps1') : path.join(root, 'tools/display-broker.ps1');
  const switchScript = packaged ? path.join(root, 'dist/win-unpacked/resources/tools/switch.ps1') : path.join(root, 'tools/switch.ps1');
  broker = spawn(powershell, ['-NoProfile','-ExecutionPolicy','Bypass','-WindowStyle','Hidden','-File',brokerScript,'-Token',brokerToken,'-PortFile',brokerPortFile,'-SwitchScript',switchScript,'-ReadyFile',brokerReady], {cwd:root,env,windowsHide:true,stdio:'ignore'});
  const deadline = Date.now() + 5000;
  while ((!fs.existsSync(brokerReady) || !fs.existsSync(brokerPortFile)) && Date.now() < deadline) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,50);
  if (!fs.existsSync(brokerReady) || !fs.existsSync(brokerPortFile)) { broker.kill(); throw new Error('Display broker did not become ready.'); }
  args.push('--pd-display-port=' + fs.readFileSync(brokerPortFile,'utf8').trim(), '--pd-display-token=' + brokerToken);
}
const child = spawn(exe, args, { cwd: root, env:appEnv, windowsHide: true, stdio: ['ignore', output, output] });
const timer = setTimeout(() => { console.error('Desktop self-test timed out.'); child.kill(); }, 90000);
child.on('error', error => { console.error(error.message); process.exitCode = 1; });
child.on('close', code => {
  clearTimeout(timer);
  fs.closeSync(output);
  let report;
  try {
    if (fs.statSync(reportFile).mtimeMs >= started) report = JSON.parse(fs.readFileSync(reportFile, 'utf8'));
  } catch {}
  if (!report) console.error('No current self-test report. See ' + path.join(profile, 'electron-launch.log'));
  else console.log(JSON.stringify(report, null, 2));
  if (broker && !broker.killed) {
    try { fs.unlinkSync(brokerReady); } catch {}
    try { fs.unlinkSync(brokerPortFile); } catch {}
    broker.kill();
  }
  process.exitCode = code === 0 && report && report.ok ? 0 : 1;
});
