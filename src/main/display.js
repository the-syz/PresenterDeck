'use strict';
const net = require('node:net');

function requestDisplayBroker(mode) {
  const port = Number(process.env.PD_DISPLAY_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return Promise.reject(new Error('显示代理未启动，请通过 PresenterDeck 启动器打开程序。'));
  return new Promise((resolve, reject) => {
    const socket = net.connect(port, '127.0.0.1');
    let data = '';
    let settled = false;
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      if (error) reject(error); else resolve(value);
    };
    const timer = setTimeout(() => finish(new Error('显示代理响应超时')), 25000);
    socket.on('connect', () => socket.write(JSON.stringify({mode,token:process.env.PD_DISPLAY_TOKEN}) + '\n'));
    socket.on('data', chunk => {
      data += chunk.toString('utf8');
      const newline = data.indexOf('\n');
      if (newline < 0) return;
      try { finish(null, JSON.parse(data.slice(0, newline))); }
      catch { finish(new Error('显示代理返回了无效响应')); }
    });
    socket.on('error', error => finish(new Error('无法连接显示代理：' + error.message)));
    socket.on('end', () => { if (!settled) finish(new Error('显示代理提前断开连接')); });
  });
}
// One production entry point. The native bridge uses a temporary interactive
// Task Scheduler task, which avoids Electron's child-process display restriction.
function createDisplayService({ apply, log = () => {}, refresh = async () => {} }) {
  let pending = null;
  async function run(mode) {
    if (!['extend', 'clone', 'internal', 'external'].includes(mode)) throw new Error('Unknown display mode: ' + mode);
    let result;
    try { result = await apply(mode); }
    catch (error) { result = { mode, ok: false, error: error.message || String(error) }; }
    let state = await refresh();
    const deadline = Date.now() + 3000;
    while (state.monitors && state.monitors.mode === mode &&
      (mode === 'extend' ? state.screens.length < 2 : state.screens.length !== 1) &&
      Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 150));
      state = await refresh();
    }
    result = { ...result, mode, actualMode: state.monitors && state.monitors.mode, screens: state.screens.length,
      ok: result.ok !== false && state.monitors && state.monitors.mode === mode && (mode === 'extend' ? state.screens.length >= 2 : state.screens.length === 1) };
    if (!result.ok && !result.error) result.error = 'Windows 未确认目标显示拓扑，请按 Win+P 手动选择。';
    log('display switch', JSON.stringify(result));
    return result;
  }
  return { switchMode(mode) {
    if (pending) return Promise.reject(new Error('显示模式正在切换，请稍候。'));
    pending = run(mode).finally(() => { pending = null; });
    return pending;
  } };
}
module.exports = { createDisplayService, requestDisplayBroker };
