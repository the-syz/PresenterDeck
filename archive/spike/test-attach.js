'use strict';
// spike: exercise the agent 'attach' command on its own (no Electron needed)
const path = require('path');
const { Agent } = require('../src/main/agent');

(async () => {
  const ag = new Agent({ scriptPath: path.join(__dirname, '..', 'native', 'agent.ps1') });
  await ag.start();
  const file = path.join(__dirname, '..', 'examples', 'selftest', 'sample.pptx');
  try {
    const r = await ag.call('attach', { path: file }, 60000);
    console.log('ATTACH OK', JSON.stringify(r).slice(0, 400));
  } catch (e) {
    console.log('ATTACH ERR', String(e.message).slice(0, 300));
  }
  try {
    const wins = await ag.call('windows', {}, 10000);
    console.log('WINDOWS TYPE', Array.isArray(wins), JSON.stringify(wins).slice(0, 300));
  } catch (e) {
    console.log('WINDOWS ERR', e.message);
  }
  ag.stop();
  process.exit(0);
})();
