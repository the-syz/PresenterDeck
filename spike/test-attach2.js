// attach test: open a deck, then attach to the same running instance
const path = require('node:path');
const { Agent } = require('../src/main/agent');

const root = path.resolve(__dirname, '..');
const ag = new Agent({
  scriptPath: path.join(root, 'native', 'agent.ps1'),
  onLog: (m) => { if (!/PDDBG (tick|hot)/.test(m)) console.log('[agent]', String(m).slice(0, 160)); },
});

(async () => {
  try {
    await ag.start();
    const file = path.join(root, 'test', 'sample.pptx');
    const o = await ag.call('open', { path: file }, 180000);
    console.log('OPEN ok slides=', o.slides, 'app=', o.app);
    const a = await ag.call('attach', { path: file }, 60000);
    console.log('ATTACH ok attached=', a.attached, 'slides=', a.slides);
    const st = await ag.call('status', {}, 15000);
    console.log('STATUS after attach', JSON.stringify(st));
    const p = await ag.call('play', { hwnd: 0, bounds: { x: 0, y: 0, width: 1280, height: 800 }, presenter: 'off' }, 60000);
    console.log('PLAY ok hwnd=', p.hwnd);
    await ag.call('stop', {}, 8000);
    console.log('STOP ok');
  } catch (e) {
    console.log('FAIL', e.message);
  } finally {
    try { await ag.call('close', {}, 20000); } catch { }
    try { ag.stop(); } catch { }
    setTimeout(() => process.exit(0), 500);
  }
})();
