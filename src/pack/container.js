'use strict';
/**
 * PresenterDeck single-file container (presenterdeck-single/1).
 *
 * The .html is the canonical editable project: gzip+base64 payload holds the
 * original deck.json, slide HTML/CSS/JS and assets. The standalone runtime is
 * regenerated on every write, so the same file opens offline in a browser and
 * in the desktop player/editor.
 */
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');

const FORMAT = 'presenterdeck-single';
const PAYLOAD_RE = /<script\b[^>]*\bid=["']pd-payload["'][^>]*>([\s\S]*?)<\/script>/i;
const TEXT_EXT = new Set(['.html', '.htm', '.css', '.js', '.mjs', '.json', '.svg', '.txt', '.md', '.xml', '.csv', '.map']);

function escHtml(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function scriptSafeJson(obj) {
  return JSON.stringify(obj).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}
function sha256(data) { return crypto.createHash('sha256').update(data).digest('hex'); }
function extOf(p) { const m = /\.[A-Za-z0-9]+$/.exec(p || ''); return m ? m[0].toLowerCase() : ''; }

/**
 * Make sure a directory exists. Existing directories need no mkdir call:
 * on Windows, mkdirSync('H:\\', { recursive: true }) fails with EPERM even
 * when the drive root exists. That breaks exports saved directly at H:\.
 */
function ensureDir(dir) {
  const target = path.resolve(dir);
  let stat = null;
  try { stat = fs.statSync(target); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  if (stat) {
    if (!stat.isDirectory()) {
      const err = new Error('目标位置不是文件夹：' + target);
      err.code = 'ENOTDIR';
      throw err;
    }
    return target;
  }
  fs.mkdirSync(target, { recursive: true });
  return target;
}

/** Validate and normalize an in-archive relative path (posix, no traversal). */
function safeRel(rel) {
  const s = String(rel || '').replace(/\\/g, '/');
  if (!s || s.startsWith('/') || /^[a-zA-Z]:/.test(s) || s.includes('\0')) throw new Error('单文件内路径非法：' + rel);
  const out = [];
  for (const part of s.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') throw new Error('单文件内路径越界：' + rel);
    out.push(part);
  }
  if (!out.length) throw new Error('单文件内路径为空');
  return out.join('/');
}

function decodePayload(payloadB64) {
  let bundle;
  try {
    bundle = JSON.parse(zlib.gunzipSync(Buffer.from(String(payloadB64 || '').trim(), 'base64')).toString('utf8'));
  } catch (e) {
    throw new Error('单文件数据损坏或不是 PresenterDeck 单文件：' + e.message);
  }
  if (!bundle || bundle.format !== FORMAT) throw new Error('不支持的 PresenterDeck 单文件格式');
  if (bundle.version !== 1) throw new Error('暂不支持的单文件版本：' + bundle.version);
  if (!bundle.deck || !Array.isArray(bundle.deck.slides) || !bundle.deck.slides.length) throw new Error('单文件里没有任何幻灯片');
  if (!bundle.files || typeof bundle.files !== 'object') throw new Error('单文件缺少页面文件');
  if (typeof bundle.manifest !== 'string') bundle.manifest = JSON.stringify(bundle.deck, null, 2) + '\n';
  try { JSON.parse(bundle.manifest); } catch (e) { throw new Error('单文件 deck.json 不是合法 JSON：' + e.message); }
  return bundle;
}

/** Parse the embedded gzipped JSON from a single HTML file or its text. */
function readSingle(file) {
  const abs = path.resolve(String(file || ''));
  let html;
  try { html = fs.readFileSync(abs, 'utf8'); } catch (e) { throw new Error('无法读取单文件：' + e.message); }
  return readSingleText(html, abs);
}
function readSingleText(html, file) {
  const m = PAYLOAD_RE.exec(String(html || ''));
  if (!m) throw new Error('这个 HTML 不是 PresenterDeck 单文件（未找到内嵌数据）');
  const bundle = decodePayload(m[1]);
  return { file: file ? path.resolve(file) : '', bundle, htmlHash: sha256(html) };
}

/** Cheap structural detection used before handing an .html file to folder loading. */
function isSingleHtml(file) {
  try {
    const ext = path.extname(String(file || '')).toLowerCase();
    if (ext !== '.html' && ext !== '.htm') return false;
    const fd = fs.openSync(file, 'r');
    let head = '', tail = '';
    try {
      const size = fs.fstatSync(fd).size;
      const b1 = Buffer.alloc(Math.min(size, 65536));
      fs.readSync(fd, b1, 0, b1.length, 0);
      head = b1.toString('utf8');
      const tl = Math.min(size, 65536);
      const b2 = Buffer.alloc(tl);
      fs.readSync(fd, b2, 0, tl, size - tl);
      tail = b2.toString('utf8');
    } finally { fs.closeSync(fd); }
    // 新单文件把数据放在文件末尾，旧版（及 unpack 后的中间文件）可能放在开头；
    // 只读首尾各 64KB 做结构识别，命中其一即可，完整校验交给 readSingle。
    const sample = head + tail;
    return /presenterdeck-single/.test(sample) && /id=["']pd-payload["']/.test(sample);
  } catch { return false; }
}

/** Build the complete standalone HTML for a bundle. */
function buildSingleHtml(bundle, opts = {}) {
  const dir = path.join(__dirname, 'standalone');
  const sharedDir = path.join(__dirname, '..', 'renderer', 'shared');
  const read = (p) => fs.readFileSync(p, 'utf8');
  const template = read(path.join(dir, 'template.html'));
  const css = read(path.join(dir, 'viewer.css'));
  const viewer = read(path.join(dir, 'viewer.js'));
  const runtimeParts = opts.runtimeParts || {
    hitRules: read(path.join(sharedDir, 'hit-rules.js')),
    deckKit: read(path.join(sharedDir, 'deck-kit.js')),
    editorMotion: read(path.join(sharedDir, 'editor-motion.js')),
  };
  const transitions = opts.transitions || read(path.join(sharedDir, 'transitions.js'));
  const runtime = [
    'window.__PD_SHARED_SOURCES__=' + scriptSafeJson(runtimeParts) + ';',
    transitions,
    viewer,
  ].join('\n;\n');
  if (/<\/script/i.test(runtime)) throw new Error('运行时脚本包含 </script>，无法内联');
  const payloadRaw = Buffer.from(JSON.stringify(bundle), 'utf8');
  const gz = zlib.gzipSync(payloadRaw, { level: 9 });
  const payloadB64 = gz.toString('base64');
  const html = template
    .split('%%TITLE%%').join(escHtml(bundle.deck.title || 'PresenterDeck'))
    .split('%%RUNTIME_CSS%%').join(css)
    .split('%%PAYLOAD%%').join(payloadB64)
    .split('%%RUNTIME_JS%%').join(runtime);
  // round-trip sanity before anything is written
  const check = decodePayload(payloadB64);
  if (check.deck.slides.length !== bundle.deck.slides.length) throw new Error('打包自检失败：页数不一致');
  return { html, payloadBytes: payloadRaw.length, gzipBytes: gz.length };
}

/** Atomically replace the single HTML in its own directory. */
function writeSingleAtomic(file, html) {
  const out = path.resolve(file);
  ensureDir(path.dirname(out));
  const tmp = out + '.pd-' + process.pid + '-' + crypto.randomBytes(3).toString('hex') + '.tmp';
  try {
    fs.writeFileSync(tmp, html, 'utf8');
    fs.renameSync(tmp, out);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch { }
    throw e;
  }
  return out;
}

/** Write bundle contents to a working directory. Only changed files are touched. */
function materialize(bundle, destDir) {
  const root = path.resolve(destDir);
  ensureDir(root);
  const written = [];
  const writeIfChanged = (rel, data) => {
    const safe = safeRel(rel);
    const full = path.join(root, ...safe.split('/'));
    const absRoot = path.resolve(root);
    if (!path.resolve(full).startsWith(absRoot + path.sep)) throw new Error('路径越界：' + rel);
    let old = null;
    try { old = fs.readFileSync(full); } catch { }
    if (old && old.equals(data)) return;
    ensureDir(path.dirname(full));
    const tmp = full + '.pd-' + process.pid + '.tmp';
    fs.writeFileSync(tmp, data);
    fs.renameSync(tmp, full);
    written.push(safe);
  };
  writeIfChanged('deck.json', Buffer.from(bundle.manifest, 'utf8'));
  for (const [rel, item] of Object.entries(bundle.files)) {
    if (!item || typeof item.data !== 'string') continue;
    const data = item.encoding === 'base64' ? Buffer.from(item.data, 'base64') : Buffer.from(item.data, 'utf8');
    writeIfChanged(rel, data);
  }
  return written;
}

/** Read a file from a bundle (deck.json resolves to the raw manifest). */
function bundleGet(bundle, rel) {
  const safe = safeRel(rel);
  if (safe === 'deck.json') return Buffer.from(bundle.manifest, 'utf8');
  const item = bundle.files[safe];
  if (!item) throw new Error('单文件里没有这个文件：' + safe);
  return item.encoding === 'base64' ? Buffer.from(item.data, 'base64') : Buffer.from(item.data, 'utf8');
}

/** Replace/add a file in a bundle. `data` may be Buffer or string. */
function bundleSet(bundle, rel, data) {
  const safe = safeRel(rel);
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(String(data), 'utf8');
  if (safe === 'deck.json') {
    const raw = buf.toString('utf8');
    let json;
    try { json = JSON.parse(raw); } catch (e) { throw new Error('deck.json 不是合法 JSON：' + e.message); }
    if (!json || !Array.isArray(json.slides) || !json.slides.length) throw new Error('deck.json 缺少 slides');
    bundle.manifest = raw;
    // Keep metadata in sync. Page fields will be re-derived when the deck loads.
    bundle.deck = { ...bundle.deck, title: json.title || bundle.deck.title };
    return;
  }
  const ext = extOf(safe);
  if (TEXT_EXT.has(ext)) bundle.files[safe] = { encoding: 'text', data: buf.toString('utf8') };
  else bundle.files[safe] = { encoding: 'base64', data: buf.toString('base64') };
}

module.exports = { FORMAT, TEXT_EXT, PAYLOAD_RE, ensureDir, readSingle, readSingleText, isSingleHtml, buildSingleHtml, writeSingleAtomic, materialize, bundleGet, bundleSet, safeRel, sha256 };
