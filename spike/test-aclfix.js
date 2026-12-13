const path = require('path');
const { Agent } = require('../src/main/agent');
(async () => {
  const ag = new Agent({ scriptPath: path.join(__dirname, '..', 'native', 'agent.ps1') });
  await ag.start(15000);
  const dirs = [path.join(__dirname, '..', 'test', 'aclfix-target')];
  const r = await ag.call('aclfix', { dirs }, 30000);
  console.log('ACLFIX', JSON.stringify(r));
  ag.stop();
  process.exit(0);
})().catch((e) => { console.error('ERR', e.message); process.exit(1); });
