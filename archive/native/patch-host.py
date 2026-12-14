import io

p = r'src/main/main.js'
s = io.open(p, encoding='utf-8').read()

# 1) module state for host info
if 'let hostInfo = null;' not in s:
    s = s.replace("let deckThumbs = [];", "let deckThumbs = [];\nlet hostInfo = null;", 1)

# 2) probe host (elevation / integrity) right after the boot log line
boot = "  log('boot', 'electron=' + process.versions.electron, 'argv=' + JSON.stringify(process.argv.slice(1)));"
probe = boot + """
  setTimeout(async () => {
    try {
      const h = await agentCall('pslist', {}, 8000);
      hostInfo = {
        user: h.user || '',
        elevated: !!h.elevated,
        integrityLevel: h.integrityLevel || 'Unknown',
        integritySids: Array.isArray(h.integritySids) ? h.integritySids : [],
        powerpnt: h.namedCount || 0,
      };
      log('host', JSON.stringify(hostInfo));
      broadcast();
    } catch (err) {
      log('host info failed', String((err && err.message) || err));
    }
  }, 2500);"""
if 'hostInfo = {' not in s:
    s = s.replace(boot, probe, 1)

# 3) clipboard file paste IPC
anchor = "  ipcMain.handle('pd:logDrop', async (e, m) => {"
paste = """  ipcMain.handle('pd:pasteFiles', async () => {
    // a file copied in Explorer arrives as CF_HDROP ("FileNameW"): UTF-16LE list, NUL separated
    const out = [];
    try {
      const buf = clipboard.readBuffer('FileNameW');
      if (buf && buf.length > 2) {
        let chars = [];
        for (let i = 0; i + 1 < buf.length; i += 2) {
          const ch = buf.readUInt16LE(i);
          if (ch === 0) {
            if (!chars.length) break;
            out.push(Buffer.from(Uint16Array.from(chars).buffer).toString('utf16le'));
            chars = [];
          } else {
            chars.push(ch);
          }
        }
      }
    } catch (err) { log('pasteFiles buffer failed', String((err && err.message) || err)); }
    if (!out.length) {
      const txt = String(clipboard.readText() || '').trim().replace(/^"|"$/g, '');
      if (txt && fs.existsSync(txt)) out.push(txt);
    }
    log('pasteFiles', JSON.stringify(out).slice(0, 300));
    return out;
  });

""" + anchor
if 'pd:pasteFiles' not in s:
    s = s.replace(anchor, paste, 1)

# 4) expose host in publicState
old_state = "function publicState() {"
if 'host: hostInfo' not in s:
    s = s.replace(old_state, old_state + "\n  const host = hostInfo;", 1)
    # find the return object start inside publicState
    idx = s.index("function publicState() {")
    ret_idx = s.index("  return {", idx)
    s = s[:ret_idx] + "  return {\n    host," + s[ret_idx + len("  return {"):]

io.open(p, 'w', encoding='utf-8', newline='\n').write(s)
print('patched main.js')
