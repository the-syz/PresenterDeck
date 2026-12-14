'use strict';
const { PptSession } = require('./ppt');
async function openPpt(file, opts, host) {
  await host.prepare();
  const session = new PptSession({ agent: host.getAgent(), engine: host.settings.get('pptEngine'), mediaDir: host.mediaDir });
  host.setSession(session);
  host.setIssue(null);
  session.on('state', host.onState);
  session.on('change', host.onChange);
  session.on('frame', host.onFrame);
  session.on('ended', host.onState);
  session.on('error', e => host.log('ppt error', e.message));
  try {
    await session.open(file, opts.attachOnly ? { attachOnly: true } : {});
    await session.start(await host.getBounds());
    host.settings.save({ lastPptFile: file, lastSourceKind: 'ppt' });
    host.onReady();
    return session.publicState();
  } catch (error) {
    let blocked;
    try {
      const raw = await host.getAgent().call('windows', {}, 10000);
      const windows = Array.isArray(raw) ? raw : (raw && raw.windows) || [];
      blocked = windows.find(window => /NUIDialog/i.test(String(window.cls || '')));
    } catch (diagnosticError) { host.log('ppt windows failed', diagnosticError.message); }
    host.setIssue({ file, blocked: !!blocked, dialogTitle: blocked ? String(blocked.title || '') : '', message: error.message, at: Date.now() });
    host.setSession(null);
    try { await session.close(); } catch {}
    throw error;
  }
}
module.exports = { openPpt };
