// attach to a manually opened PowerPoint instance (no automation launch)
const path = require('node:path');
const { Agent } = require('../src/main/agent');

const root = path.resolve(__dirname, '..');
const file = process.argv[2] || 'D:\\pd-temp\\sample.pptx';
const ag = new Agent({
  scriptPath: path.join(root, 'native', 'agent.ps1'),
  onLog: (m) => { if (/attach|open/i.test(String(m))) console.log('[agent]', String(m).slice(0, 160)); },
});

(async () => {
  try {
    await ag.start();
    const a = await ag.call('attach', { path: file }, 60000);
    console.log('ATTACH ok attached=', a.attached, 'slides=', a.slides, 'title=', a.title);
    const p = await ag.call('play', { hwnd: 0, bounds: { x: 0, y: 0, width: 1280, height: 800 }, presenter: 'off' }, 60000);
    console.log('PLAY ok hwnd=', p.hwnd);
    const st = await ag.call('status', {}, 15000);
    console.log('STATUS', JSON.stringify(st));
    await ag.call('stop', {}, 8000);
    console.log('STOP ok');
  } catch (e) {
    console.log('FAIL', e.message);
  } finally {
    try { ag.stop(); } catch { }
    setTimeout(() => process.exit(0), 400);
  }
})();
