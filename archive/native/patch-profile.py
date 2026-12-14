import io

p = r'src/main/main.js'
s = io.open(p, encoding='utf-8').read()

# ---------- 1) profile fallback for un-writable userData (admin-created profile) ----------
anchor = "const gotSingleLock = app.requestSingleInstanceLock();"
if 'PresenterDeck-profile' not in s:
    block = """// A previous run "as administrator" can leave %APPDATA%\\PresenterDeck un-writable.
// Chromium then fails to create its cache and the whole app dies before showing a window.
function dirWritable(dir) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const t = path.join(dir, '.w' + Date.now());
    fs.writeFileSync(t, 'x');
    fs.unlinkSync(t);
    return true;
  } catch (err) { return false; }
}

if (!dirWritable(app.getPath('userData'))) {
  const alt = path.join(process.env.LOCALAPPDATA || require('node:os').tmpdir(), 'PresenterDeck-profile');
  try {
    fs.mkdirSync(alt, { recursive: true });
    app.setPath('userData', alt);
  } catch (err) { }
}

""" + anchor
    s = s.replace(anchor, block, 1)

# ---------- 2) tell the user why a second launch exits ----------
old = """const gotSingleLock = app.requestSingleInstanceLock();
if (!gotSingleLock) {
  // Another instance owns the app; it will surface itself via second-instance.
  app.quit();
} else {"""
new = """const gotSingleLock = app.requestSingleInstanceLock();
if (!gotSingleLock) {
  // Another instance owns the app; it will surface itself via second-instance.
  // Say so instead of vanishing: a silent exit looks like "the exe does not start".
  try {
    dialog.showErrorBox('PresenterDeck 已经在运行',
      '已有另一个 PresenterDeck 窗口在运行（可能是最小化或被其他窗口挡住）。\\n\\n' +
      '请先在任务栏/Alt+Tab 里找到它。如果找不到，请在任务管理器里结束 PresenterDeck.exe 后重试。');
  } catch (e) { }
  app.quit();
} else {"""
if 'PresenterDeck 已经在运行' not in s:
    s = s.replace(old, new, 1)

io.open(p, 'w', encoding='utf-8', newline='\n').write(s)
print('profile fallback + single instance message')
