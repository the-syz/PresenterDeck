// usage: node spike/agent-call.js <cmd> [json]
'use strict';
const path = require('node:path');
const { Agent } = require('../src/main/agent');

(async () => {
  const cmd = process.argv[2];
  const args = process.argv[3] ? JSON.parse(process.argv[3]) : {};
  const ag = new Agent({ scriptPath: path.join(__dirname, '..', 'native', 'agent.ps1') });
  await ag.start();
  try {
    const r = await ag.call(cmd, args, 40000);
    console.log(JSON.stringify(r, null, 1).slice(0, 6000));
  } catch (e) {
    console.log('ERR', e.message);
  }
  await ag.stop();
  process.exit(0);
})();
