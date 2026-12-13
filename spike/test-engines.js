'use strict';
const { Agent } = require('../src/main/agent');
(async () => {
  const ag = new Agent({ scriptPath: require('node:path').join(__dirname, '..', 'native', 'agent.ps1') });
  await ag.start();
  try {
    const e = await ag.call('engines', { preferred: 'auto' }, 30000);
    console.log('ENGINES', JSON.stringify(e));
    const t = await ag.call('topology-report', {}, 30000);
    console.log('TOPOLOGY', JSON.stringify(t));
  } catch (err) {
    console.log('ERR', err.message);
  } finally {
    ag.stop();
  }
})();
