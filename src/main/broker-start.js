'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { spawn } = require('node:child_process');

// Only a short-lived, per-launch loopback endpoint. The installed app does
// not need to launch a detached PowerShell script or change renderer sandboxing.
// Windows PowerShell can take several seconds to start on a cold launch (or
// while endpoint protection scans the first run of a freshly installed app).
// Keep the permit for the full cold start instead of failing after five seconds.
function startDisplayBroker({ resources, temp, userData = temp, env, timeoutMs = 15000 }) {
  const dir = path.join(temp, 'pd-broker-' + process.pid + '-' + require('node:crypto').randomBytes(8).toString('hex'));
  const portFile = path.join(dir, 'port');
  const readyFile = path.join(dir, 'ready');
  const script = path.join(resources, 'tools', 'display-broker.ps1');
  const switchScript = path.join(resources, 'tools', 'switch.ps1');
  const powershell = path.join(env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const token = require('node:crypto').randomBytes(32).toString('hex');
  const clean = () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} };
  if (!fs.existsSync(script) || !fs.existsSync(switchScript)) {
    return Promise.reject(new Error('显示切换文件缺失，请重新安装或使用压缩版启动器。'));
  }
  try { fs.mkdirSync(dir, { recursive: true }); } catch (e) {
    return Promise.reject(new Error('无法创建临时目录：' + e.message));
  }
  const child = spawn(powershell, ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', script,
    '-Token', token, '-PortFile', portFile, '-SwitchScript', switchScript, '-ReadyFile', readyFile], {
    env: { ...env, TEMP: temp, TMP: temp }, windowsHide: true, stdio: 'ignore',
  });
  let exited = false; let stopping = false;
  const stop = () => {
    if (!stopping) {
      stopping = true; exited = true;
      if (child.exitCode === null && child.signalCode === null) { try { child.kill(); } catch {} }
      clean();
    }
  };
  child.once('error', () => { exited = true; });
  child.once('exit', () => { exited = true; });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { stop(); reject(new Error('显示切换服务未能启动，请使用 Win+P。')); }, timeoutMs);
    const handshake = (retry = false) => {
      if (exited) return; // Wait for timeout instead of an uncaught fs error.
      try {
        if (fs.existsSync(readyFile) && fs.existsSync(portFile)) {
          const ready = fs.readFileSync(readyFile, 'utf8').trim();
          const port = Number(fs.readFileSync(portFile, 'utf8'));
          if (ready !== String(child.pid) || !Number.isInteger(port) || port < 1024 || port > 65535) return;
          clearTimeout(timer); exited = true;
          resolve({ port, token, stop });
          return;
        }
      } catch (e) {
        if (!retry) return setTimeout(handshake, 100);
        stop(); clearTimeout(timer); reject(new Error('显示切换服务初始化失败：' + e.message)); return;
      }
      setTimeout(handshake, 100);
    };
    handshake();
  });
}
module.exports = { startDisplayBroker };
