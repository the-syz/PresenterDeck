'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const root = path.join(__dirname, '..');
const packaged = process.argv.includes('--packaged');
const profile = path.join(root, packaged ? '.userdata-test-packaged' : '.userdata-test-source');
const temp = path.join(profile, 'temp');
fs.mkdirSync(temp, { recursive: true });
const reportFile = path.join(profile, 'media', 'selftest-report.json');
const started = Date.now();
const env = { ...process.env, TEMP: temp, TMP: temp };
delete env.ELECTRON_RUN_AS_NODE;
const exe = packaged ? path.join(root, 'dist/win-unpacked/PresenterDeck.exe') : require('electron');
const args = packaged ? [] : [root];
args.push('--selftest', '--no-sandbox', '--disable-gpu-sandbox', '--user-data-dir=' + profile);
const output = fs.openSync(path.join(profile, 'electron-launch.log'), 'w');
const child = spawn(exe, args, { cwd: root, env, windowsHide: true, stdio: ['ignore', output, output] });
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
  process.exitCode = code === 0 && report && report.ok ? 0 : 1;
});
