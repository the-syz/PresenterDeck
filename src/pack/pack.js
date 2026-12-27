'use strict';
/**
 * PresenterDeck single-file packer (prototype).
 *
 * Input : a deck folder (deck.json + slides/*.html + assets/*)
 * Output: one self-contained .html — gzip+base64 payload + inline standalone runtime.
 * The payload stores only files reachable from the manifest's slides.
 */
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { loadDeck } = require('../main/deck');
const { buildSingleHtml, writeSingleAtomic } = require('./container');

const TEXT_EXT = new Set(['.html', '.htm', '.css', '.js', '.mjs', '.json', '.svg', '.txt', '.md', '.xml', '.csv', '.map']);
const ASSET_EXT_RE = /\.(?:svg|png|jpe?g|gif|webp|bmp|ico|json|js|mjs|css|woff2?|ttf|otf|eot|mp4|webm|ogg|mp3|wav|pdf|html?)$/i;
const SCANNABLE = new Set(['.html', '.htm', '.css', '.svg', '.js', '.mjs']);

function toPosix(p) { return String(p || '').replace(/\\/g, '/'); }
function extOf(p) { const m = /\.[A-Za-z0-9]+$/.exec(p || ''); return m ? m[0].toLowerCase() : ''; }
function posixNormalize(p) {
  const out = [];
  for (const part of String(p).replace(/\\/g, '/').split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') { if (!out.length) return null; out.pop(); }
    else out.push(part);
  }
  return out.join('/');
}

/** Resolve a reference found inside `fromRel` to a root-relative posix path, or null. */
function resolveLocalRef(fromRel, ref) {
  let r = String(ref == null ? '' : ref).trim();
  if (!r) return null;
  if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(r)) return null;
  let clean = r.split('#')[0].split('?')[0];
  if (!clean) return null;
  try { clean = decodeURIComponent(clean); } catch { }
  if (clean.startsWith('/__pdeck/')) return null;
  clean = clean.replace(/\\/g, '/');
  let rel;
  if (clean.startsWith('/')) rel = posixNormalize(clean.slice(1));
  else {
    const dir = fromRel.includes('/') ? fromRel.slice(0, fromRel.lastIndexOf('/')) : '';
    rel = posixNormalize((dir ? dir + '/' : '') + clean);
  }
  return rel || null;
}

function collectFromHtml(text) {
  const refs = [];
  // Attributes are scanned on markup only: inline JS such as `im.src = snapshot;`
  // must not be mistaken for an unquoted src="..." attribute.
  const markup = String(text).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
  let m;
  const attr = /\b(?:src|href|poster|data-src|data-background|data-background-image|xlink:href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi;
  while ((m = attr.exec(markup))) refs.push(m[1] != null ? m[1] : (m[2] != null ? m[2] : m[3]));
  const srcset = /\bsrcset\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
  while ((m = srcset.exec(markup))) {
    for (const part of String(m[1] != null ? m[1] : m[2]).split(',')) {
      const first = part.trim().split(/\s+/)[0];
      if (first) refs.push(first);
    }
  }
  refs.push(...collectUrlRefs(markup));
  // Quoted asset paths inside inline scripts (e.g. const url = "../assets/x.svg").
  refs.push(...collectFromJs(text));
  return refs;
}
function collectUrlRefs(text) {
  const refs = [];
  let m;
  const url = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)'"]*))\s*\)/gi;
  while ((m = url.exec(text))) {
    const v = String(m[1] != null ? m[1] : (m[2] != null ? m[2] : m[3] || '')).trim();
    if (v) refs.push(v);
  }
  const imp = /@import\s+(?:"([^"]+)"|'([^']+)')/gi;
  while ((m = imp.exec(text))) refs.push(m[1] != null ? m[1] : m[2]);
  return refs;
}
function collectFromJs(text) {
  // Only obvious quoted relative paths that end in a known asset extension; do not try to execute JS.
  const refs = [];
  const re = /["'`]([^"'`\r\n]{1,240})["'`]/g;
  let m;
  while ((m = re.exec(text))) {
    const s = m[1];
    if (!ASSET_EXT_RE.test(s)) continue;
    if (/^(?:https?:|data:|blob:|about:|mailto:|javascript:)/i.test(s)) continue;
    if (/[\s<>]/.test(s)) continue;
    if (s.startsWith('/__pdeck/')) continue;
    refs.push(s);
  }
  return refs;
}

function scanRefs(text, rel, ext) {
  if (ext === '.html' || ext === '.htm' || ext === '.svg') return collectFromHtml(text);
  if (ext === '.css') return collectUrlRefs(text);
  if (ext === '.js' || ext === '.mjs') return collectFromJs(text);
  return [];
}

function fileInfo(root, rel) {
  const full = path.join(root, ...rel.split('/'));
  try { const st = fs.statSync(full); return st.isFile() ? { full, size: st.size } : null; } catch { return null; }
}

/** BFS over actual local references starting from the manifest slides. */
function collectReachable(root, deck) {
  const included = new Set();
  const missing = new Set();
  const queue = [];
  const push = (rel) => { if (rel && !included.has(rel) && fileInfo(root, rel)) queue.push(rel); };
  for (const s of deck.slides) push(toPosix(s.rel));
  while (queue.length) {
    const rel = queue.shift();
    if (included.has(rel)) continue;
    const info = fileInfo(root, rel);
    if (!info) continue;
    included.add(rel);
    const ext = extOf(rel);
    if (!SCANNABLE.has(ext)) continue;
    const text = fs.readFileSync(info.full, 'utf8');
    for (const raw of scanRefs(text, rel, ext)) {
      const dep = resolveLocalRef(rel, raw);
      if (!dep) continue;
      const di = fileInfo(root, dep);
      if (di) { if (!included.has(dep)) queue.push(dep); }
      else if (ext !== '.js' && ext !== '.mjs') missing.add(dep + '  ←  ' + rel);
    }
  }
  return { included: [...included].sort(), missing: [...missing].sort() };
}

function stripDeck(deck) {
  return {
    mode: 'deck',
    title: deck.title,
    width: deck.width,
    height: deck.height,
    theme: deck.theme || {},
    transition: deck.transition || { type: 'none', duration: 0.5, easing: 'ease-out' },
    slides: deck.slides.map((s) => ({
      index: s.index,
      title: s.title,
      rel: toPosix(s.rel),
      notes: s.notes || '',
      steps: s.steps || 0,
      interactive: !!s.interactive,
      fullscreen: !!s.fullscreen,
      transition: s.transition,
    })),
  };
}

function escHtml(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function scriptSafeJson(obj) {
  return JSON.stringify(obj).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

/**
 * Pack a deck folder into a single HTML file.
 * @param {string} folder
 * @param {string} outputPath
 * @returns {{output:string,bytes:number,pages:number,files:number,payloadBytes:number,gzipBytes:number,missing:string[]}}
 */
function packDeck(folder, outputPath, options = {}) {
  const root = path.resolve(folder);
  const deck = loadDeck(root);
  if (deck.mode !== 'deck') throw new Error('只支持 deck.json 结构的网页演示文件夹');
  const manifestRaw = fs.readFileSync(path.join(root, 'deck.json'), 'utf8');
  const { included, missing } = collectReachable(root, deck);

  const files = {};
  let rawBytes = 0;
  for (const rel of included) {
    const info = fileInfo(root, rel);
    const buf = fs.readFileSync(info.full);
    rawBytes += buf.length;
    const ext = extOf(rel);
    if (TEXT_EXT.has(ext)) files[rel] = { encoding: 'text', data: buf.toString('utf8') };
    else files[rel] = { encoding: 'base64', data: buf.toString('base64') };
  }
  const bundle = {
    format: 'presenterdeck-single',
    version: 1,
    generator: 'PresenterDeck pack',
    deck: stripDeck(deck),
    manifest: manifestRaw,
    files,
  };
  const out = path.resolve(outputPath);
  const built = buildSingleHtml(bundle);
  writeSingleAtomic(out, built.html);

  return {
    output: out,
    bytes: Buffer.byteLength(built.html, 'utf8'),
    pages: deck.slides.length,
    files: included.length,
    payloadBytes: built.payloadBytes,
    gzipBytes: built.gzipBytes,
    rawAssetsBytes: rawBytes,
    missing,
  };
}

module.exports = { packDeck, collectReachable, scanRefs, resolveLocalRef };
