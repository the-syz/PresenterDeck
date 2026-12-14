'use strict';
// One production entry point. The native bridge uses a temporary interactive
// Task Scheduler task, which avoids Electron's child-process display restriction.
function createDisplayService({ apply, log = () => {}, refresh = async () => {} }) {
  let pending = null;
  async function run(mode) {
    if (!['extend', 'clone', 'internal', 'external'].includes(mode)) throw new Error('Unknown display mode: ' + mode);
    let result;
    try { result = await apply(mode); }
    catch (error) { result = { mode, ok: false, error: error.message || String(error) }; }
    const state = await refresh();
    result = { ...result, mode, actualMode: state.monitors && state.monitors.mode, screens: state.screens.length,
      ok: result.ok !== false && state.monitors && state.monitors.mode === mode };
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
module.exports = { createDisplayService };
