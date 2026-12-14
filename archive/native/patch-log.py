import io, sys, re
p = r'E:\HuaweiMoveData\Users\沈\Documents\deepseek-harness\default-workspace\presenterdeck\src\main\main.js'
s = open(p, encoding='utf-8').read()
start = s.index('function log(...a) {')
end = s.index('function getAgent()')
new = '''function log(...a) {
  const line = new Date().toISOString() + ' ' + a.join(' ') + '\\n';
  const targets = [path.join(mediaDir, 'app.log')];
  try { targets.push(path.join(app.getPath('userData'), 'app.log')); } catch (e) {}
  try { targets.push(path.join(app.getPath('appData'), 'presenterdeck-media', 'app.log')); } catch (e) {}
  for (const f of targets) {
    try { fs.appendFileSync(f, line); return; } catch (e) {}
  }
}

'''
s = s[:start] + new + s[end:]
open(p, 'w', encoding='utf-8', newline='\n').write(s)
print('ok', len(s))
