'use strict';
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { listenLocal } = require('./local-server');
const { normalize: normalizeTransition } = require('../renderer/shared/transitions');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
};

function readIfExists(file) {
  try { return fs.readFileSync(file, 'utf8'); } catch { return null; }
}

function extractMeta(html, name) {
  if (!html) return null;
  const re = new RegExp('<meta[^>]+name=["\']' + name + '["\'][^>]*content=["\']([^"\']*)["\']', 'i');
  const m = html.match(re);
  return m ? m[1] : null;
}

function extractNotes(html) {
  if (!html) return '';
  const m = html.match(/<script[^>]+type=["']application\/deck-notes["'][^>]*>([\s\S]*?)<\/script>/i);
  return m ? m[1].trim() : '';
}

function detectReveal(folder) {
  const index = readIfExists(path.join(folder, 'index.html'));
  if (!index) return false;
  return /class=["'][^"']*\breveal\b/.test(index) || /Reveal\.initialize/.test(index);
}

/**
 * Load a deck folder. Supported layouts:
 *  1) deck.json  (spec: title, size, slides[{src,notes,steps,interactive}])
 *  2) reveal.js presentation (index.html with .reveal)
 * Throws with a friendly message when neither is present.
 */
function loadDeck(folder) {
  const abs = path.resolve(folder);
  const st = (() => { try { return fs.statSync(abs); } catch { return null; } })();
  if (!st || !st.isDirectory()) throw new Error('不是一个文件夹：' + folder);

  const manifestPath = path.join(abs, 'deck.json');
  const manifest = readIfExists(manifestPath);

  if (manifest) {
    let json;
    try { json = JSON.parse(manifest); } catch (e) {
      throw new Error('deck.json 不是合法 JSON：' + e.message);
    }
    const size = Array.isArray(json.size) ? json.size : (json.size && [json.size.width, json.size.height]) || [1280, 720];
    // Page transitions: deck-level default, overridable per slide. Stored normalized on every slide.
    const deckTransition = normalizeTransition(json.transition);
    const slides = (json.slides || []).map((s, i) => {
      if (!s || (!s.src && !s.file && !s.href)) throw new Error('deck.json 第 ' + (i + 1) + ' 页缺少 src');
      const rel = String(s.src || s.file || s.href).replace(/^\/+/, '');
      const file = path.join(abs, rel);
      if (!fs.existsSync(file)) throw new Error('deck.json 第 ' + (i + 1) + ' 页文件不存在：' + rel);
      const html = /\.html?$/i.test(rel) ? readIfExists(file) : null;
      const metaSteps = extractMeta(html, 'deck-steps');
      const notes = (s.notes != null)
        ? String(s.notes)
        : extractNotes(html);
      return {
        index: i + 1,
        title: s.title || extractMeta(html, 'deck-title') || '第 ' + (i + 1) + ' 页',
        rel,
        notes,
        steps: Number.isFinite(s.steps) ? s.steps : (metaSteps ? parseInt(metaSteps, 10) : 0),
        interactive: !!s.interactive,
        fullscreen: !!s.fullscreen,
        transition: normalizeTransition(s.transition, deckTransition),
      };
    });
    if (!slides.length) throw new Error('deck.json 里没有任何幻灯片');
    return {
      mode: 'deck',
      folder: abs,
      title: json.title || path.basename(abs),
      width: size[0] || 1280,
      height: size[1] || 720,
      theme: json.theme || {},
      transition: deckTransition,
      slides,
    };
  }

  if (detectReveal(abs)) {
    return {
      mode: 'reveal',
      folder: abs,
      title: path.basename(abs),
      width: 1280,
      height: 720,
      theme: {},
      slides: [],
    };
  }

  throw new Error('文件夹里没有 deck.json，也不是 reveal.js 演示（index.html 缺少 .reveal）');
}


function countPdfPages(buf) {
  const text = buf.toString('latin1');
  const m = text.match(/\/Type\s*\/Page[^s]/g);
  if (m && m.length) return m.length;
  const n = text.match(/\/Count\s+(\d+)/);
  return n ? parseInt(n[1], 10) : 0;
}

/**
 * Play a plain PDF. Used as the compatibility fallback for PowerPoint decks:
 * the presentation is exported once, then rendered by Chromium's PDF viewer
 * with the same presenter view / next-page preview as an HTML deck.
 */
function loadPdfDeck(file) {
  const abs = path.resolve(file);
  const st = (() => { try { return fs.statSync(abs); } catch { return null; } })();
  if (!st || !st.isFile()) throw new Error('PDF 文件不存在：' + file);
  const buf = fs.readFileSync(abs);
  const pages = Math.max(1, countPdfPages(buf));
  const slides = [];
  for (let i = 1; i <= pages; i++) {
    slides.push({ index: i, title: '第 ' + i + ' 页', rel: 'pdf', notes: '', steps: 0, interactive: false, fullscreen: false });
  }
  return {
    mode: 'pdf',
    folder: path.dirname(abs),
    pdfFile: abs,
    title: path.basename(abs, path.extname(abs)),
    width: 1280,
    height: 720,
    theme: {},
    slides,
  };
}

function safeJoin(root, urlPath) {
  try {
    const decoded = decodeURIComponent(urlPath.split('?')[0]);
    const target = path.resolve(root, '.' + decoded.replaceAll('\\', '/'));
    const relative = path.relative(root, target);
    return relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative) ? null : target;
  } catch { return null; }
}

/**
 * Static server for the deck folder. Also exposes the audience viewer so the
 * slides and the player share one origin (iframes, postMessage, fetch all work).
 */
class DeckServer {
  constructor({ rendererDir }) {
    this.rendererDir = rendererDir;
    this.server = null;
    this.port = 0;
    this.root = null;
    this.deck = null;
    this.version = 0;
  }

  /** Change this after the deck was reloaded from disk so slide URLs bust caches. */
  bumpVersion() {
    this.version = (this.version || 0) + 1;
    return this.version;
  }

  start(deck) {
    return new Promise((resolve, reject) => {
      this.root = deck.folder;
      this.deck = deck;
      const server = http.createServer((req, res) => this._handle(req, res));
      listenLocal(server).then(port => {
        this.server = server;
        this.port = port;
        server.on('error', () => { if (this.server === server) this.stop(); });
        resolve('http://127.0.0.1:' + this.port);
      }).catch(reject);
    });
  }

  stop() {
    if (this.server) { try { this.server.close(); } catch { } this.server = null; }
  }

  slideUrl(index) {
    const s = this.deck.slides[index - 1];
    if (!s) return null;
    if (this.deck.mode === 'pdf') return 'http://127.0.0.1:' + this.port + '/__pdeck/pdfpage?page=' + index;
    return 'http://127.0.0.1:' + this.port + '/' + s.rel.split(path.sep).map(encodeURIComponent).join('/')
      + (this.version ? '?v=' + this.version : '');
  }

  _handle(req, res) {
    const url = req.url || '/';
    if (url.startsWith('/__pdeck/')) {
      const rest = url.slice('/__pdeck/'.length).split('?')[0];
      if (rest === 'pdfpage') {
        const page = Math.max(1, parseInt((url.split('?')[1] || '').replace(/^.*page=(\d+).*$/, '$1'), 10) || 1);
        const html = '<!doctype html><html><head><meta charset="utf-8">'
          + '<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}'
          + 'iframe{display:block;width:calc(100% + 22px);height:calc(100% + 22px);margin:-1px 0 0 -1px;border:0}</style></head><body>'
          + '<iframe scrolling="no" src="/__pdeck/pdfdata#page=' + page + '&toolbar=0&navpanes=0&view=Fit"></iframe>'
          + '<script>document.addEventListener("click",function(){try{parent.postMessage({type:"pd:next"},"*")}catch(e){}})</script>'
          + '</body></html>';
        res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-store' });
        res.end(html);
        return;
      }
      if (rest === 'pdfdata') {
        let buf = null;
        try { buf = fs.readFileSync(this.deck.pdfFile); } catch { }
        if (!buf) { res.writeHead(404).end('pdf missing'); return; }
        res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': buf.length, 'Cache-Control': 'no-store' });
        res.end(buf);
        return;
      }
      if (rest === 'deck.json') {
        const body = JSON.stringify(this.deck);
        res.writeHead(200, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
        res.end(body);
        return;
      }
      // only expose the player UI (presenter / audience / shared kit), never other app files
      const m = rest.match(/^(presenter|audience|shared)\/([A-Za-z0-9_.-]+)$/);
      if (!m) { res.writeHead(404).end('not found'); return; }
      const file = path.join(this.rendererDir, m[1], m[2]);
      const buf = (() => { try { return fs.readFileSync(file); } catch { return null; } })();
      if (!buf) { res.writeHead(404).end('viewer asset missing'); return; }
      const ext = path.extname(file);
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(buf);
      return;
    }
    const file = safeJoin(this.root, url);
    if (!file) { res.writeHead(403).end('forbidden'); return; }
    let st = null;
    try { st = fs.statSync(file); } catch { }
    if (!st) { res.writeHead(404).end('not found'); return; }
    const target = st.isDirectory() ? path.join(file, 'index.html') : file;
    let data;
    try { data = fs.readFileSync(target); } catch { res.writeHead(404).end('not found'); return; }
    if (/\.html?$/i.test(target) && this.deck && this.deck.mode === 'deck') {
      // Only the top-level slide documents get the kit. Inject it into EVERY slide (not just
      // pages that use data-pd-effect): the kit is what turns a trusted click on empty space
      // into "next", and older decks never included it themselves.
      const isSlide = this.deck.slides.some((s) => path.resolve(this.root, s.rel) === path.resolve(target));
      if (isSlide) {
        let source = data.toString('utf8');
        // pages that already include the kit (statically or via document.write) are left alone
        if (!/deck-kit\.js/.test(source)) {
          if (!/hit-rules\.js/.test(source)) source += '\n<script src="/__pdeck/shared/hit-rules.js"></script>';
          source += '\n<script src="/__pdeck/shared/deck-kit.js"></script>';
        }
        if (/data-pd-effect\s*=/.test(source) || /data-pd-effect\s*=/.test(data.toString('utf8'))) {
          source += '\n<script src="/__pdeck/shared/editor-motion.js"></script>';
        }
        data = Buffer.from(source);
      }
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(target).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    res.end(data);
  }
}

module.exports = { loadDeck, loadPdfDeck, DeckServer, detectReveal };
