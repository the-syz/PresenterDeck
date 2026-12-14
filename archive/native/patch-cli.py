import re
p = r'E:\HuaweiMoveData\Users\沈\Documents\deepseek-harness\default-workspace\presenterdeck\src\main\main.js'
s = open(p, encoding='utf-8').read()

# 1) single instance lock + boot log placed right after mediaDir block
anchor = '})();\n\nfunction log('
assert anchor in s
s = s.replace(anchor, '''})();

const gotSingleLock = app.requestSingleInstanceLock();
if (!gotSingleLock) {
  // Another instance owns the app; it will surface itself via second-instance.
  app.quit();
} else {
  app.on('second-instance', () => {
    if (consoleWin) {
      if (consoleWin.isMinimized()) consoleWin.restore();
      consoleWin.show();
      consoleWin.focus();
    }
  });
}

function log(''', 1)

# 2) CLI target picker before lifecycle section
anchor2 = '/* ---------------- lifecycle ---------------- */'
assert anchor2 in s
s = s.replace(anchor2, '''function pickCliTarget() {
  const argv = process.argv.slice(1);
  for (const raw of argv) {
    if (!raw || raw.startsWith('-') || raw === '.') continue;
    const p = path.resolve(raw.replace(/^"|"$/g, ''));
    if (!fs.existsSync(p)) continue;
    if (/\\.(pptx?|ppsx?|potx?)$/i.test(p)) return p;
    try {
      if (fs.statSync(p).isDirectory()) {
        if (fs.existsSync(path.join(p, 'deck.json')) || fs.existsSync(path.join(p, 'index.html'))) return p;
      }
    } catch (e) {}
  }
  return null;
}

/* ---------------- lifecycle ---------------- */''', 1)

# 3) boot log + CLI open inside whenReady
anchor3 = '''  broadcast();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createConsole(); });'''
assert anchor3 in s
s = s.replace(anchor3, '''  broadcast();
  log('boot', 'electron=' + process.versions.electron, 'argv=' + JSON.stringify(process.argv.slice(1)));
  const target = pickCliTarget();
  if (target) {
    log('cli target', target);
    try {
      if (/\\.(pptx?|ppsx?|potx?)$/i.test(target)) await startPpt(target);
      else await startDeck(target);
    } catch (e) {
      log('cli open failed', e && e.message);
    }
  }
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createConsole(); });''', 1)

open(p, 'w', encoding='utf-8', newline='\n').write(s)
print('ok', len(s))
