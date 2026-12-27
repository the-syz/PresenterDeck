/* PresenterDeck single-file runtime — decodes the embedded payload and plays it offline. */
(function () {
  'use strict';

  const S = window.__PD_SHARED_SOURCES__ || {};
  const $ = (id) => document.getElementById(id);
  const CLOSE = '<' + '/script>';
  const MIME = {
    '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
    '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon', '.bmp': 'image/bmp',
    '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf',
    '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
    '.pdf': 'application/pdf', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8',
  };

  let deck = null;
  let files = {};
  const rawUrls = new Map();
  const cssDone = new Map();
  const cssBusy = new Set();
  const slideDocs = new Map();

  function extOf(p) {
    const m = /\.([A-Za-z0-9]+)$/.exec(p || '');
    return m ? '.' + m[1].toLowerCase() : '';
  }
  function htmlEsc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function dirname(p) { const i = p.lastIndexOf('/'); return i < 0 ? '' : p.slice(0, i); }
  function normalize(p) {
    const out = [];
    for (const part of String(p).replace(/\\/g, '/').split('/')) {
      if (!part || part === '.') continue;
      if (part === '..') { if (!out.length) return null; out.pop(); }
      else out.push(part);
    }
    return out.join('/');
  }
  function resolveRef(ref, baseRel) {
    let r = String(ref == null ? '' : ref).trim();
    if (!r) return null;
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(r)) return null;
    const clean = r.split('#')[0].split('?')[0];
    if (!clean) return null;
    let dec = clean;
    try { dec = decodeURIComponent(clean); } catch (e) { }
    if (dec.startsWith('/__pdeck/')) return null;
    if (dec.startsWith('/')) return normalize(dec.slice(1));
    return normalize((baseRel ? dirname(baseRel) + '/' : '') + dec);
  }
  function refSuffix(ref) {
    const m = /([?#][\s\S]*)$/.exec(String(ref || ''));
    return m ? m[1] : '';
  }
  function textOf(rel) {
    const f = files[rel];
    if (!f) return null;
    return f.encoding === 'text' ? f.data : null;
  }
  function bytesOf(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }
  function mimeOf(rel) { return MIME[extOf(rel)] || 'application/octet-stream'; }
  // A library source can contain the literal closing tag inside a comment or string
  // (deck-kit's usage header does). Escape it so HTML parsers keep the inline script open.
  function inlineSafeScript(js) { return String(js || '').replace(/<\/script/gi, '<\\/script'); }

  /* ---------- virtual file system -> blob URLs ---------- */
  function rewriteCssRefs(text, baseRel) {
    let out = String(text);
    out = out.replace(/@import\s+(?:"([^"]+)"|'([^']+)')/gi, (m, a, b) => {
      const ref = (a != null ? a : b) || '';
      const dep = resolveRef(ref, baseRel);
      if (!dep || !files[dep]) return m;
      const u = extOf(dep) === '.css' ? cssUrl(dep) : rawUrls.get(dep);
      return u ? '@import url("' + u + '")' : m;
    });
    out = out.replace(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)'"]*))\s*\)/gi, (m, a, b, c) => {
      const ref = String(a != null ? a : (b != null ? b : (c || ''))).trim();
      const dep = resolveRef(ref, baseRel);
      if (!dep || !files[dep]) return m;
      const u = extOf(dep) === '.css' ? cssUrl(dep) : rawUrls.get(dep);
      return u ? 'url("' + u + '")' : m;
    });
    return out;
  }
  function cssUrl(rel) {
    if (rawUrls.has(rel)) return rawUrls.get(rel);
    if (cssDone.has(rel)) return cssDone.get(rel);
    if (cssBusy.has(rel)) return '';
    cssBusy.add(rel);
    const text = textOf(rel) || '';
    const url = URL.createObjectURL(new Blob([rewriteCssRefs(text, rel)], { type: 'text/css; charset=utf-8' }));
    cssBusy.delete(rel);
    cssDone.set(rel, url);
    rawUrls.set(rel, url);
    return url;
  }
  function buildAssetUrls() {
    const all = Object.keys(files);
    // 1) binary + script + svg assets first (raw blobs)
    for (const rel of all) {
      const ext = extOf(rel);
      if (ext === '.css' || ext === '.html' || ext === '.htm') continue;
      const f = files[rel];
      let blob;
      if (f.encoding === 'base64') blob = new Blob([bytesOf(f.data)], { type: mimeOf(rel) });
      else blob = new Blob([f.data], { type: mimeOf(rel) });
      rawUrls.set(rel, URL.createObjectURL(blob));
    }
    // 2) CSS (resolves url() and @import against the blob map)
    for (const rel of all) if (extOf(rel) === '.css') cssUrl(rel);
  }

  function rewriteSrcset(val, baseRel, rel) {
    return String(val).split(',').map((part) => {
      const bits = part.trim().split(/\s+/);
      if (!bits[0]) return part;
      const dep = resolveRef(bits[0], baseRel);
      if (dep && rawUrls.has(dep) && !files[dep].isSlide) {
        bits[0] = rawUrls.get(dep) + refSuffix(bits[0]);
        return bits.join(' ');
      }
      return part;
    }).join(', ');
  }

  const KEY_FORWARD = [
    '(function () {',
    '  window.addEventListener("keydown", function (e) {',
    '    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;',
    '    var t = e.target;',
    '    if (t && t.closest && t.closest("input,textarea,select,[contenteditable=true]")) return;',
    '    var k = e.key;',
    '    var allowed = ["ArrowRight","ArrowDown","ArrowLeft","ArrowUp","PageDown","PageUp"," ","Spacebar","Enter","Home","End","f","F","b","B"];',
    '    if (allowed.indexOf(k) < 0) return;',
    '    if ((k === " " || k === "Spacebar" || k === "Enter") && t && t.closest && t.closest("a,button,[role=button],[data-action],[data-pd-click]")) return;',
    '    window.parent.postMessage({ type: "pd:key", key: k, code: e.code }, "*");',
    '  }, false);',
    '})();',
  ].join('\n');

  function rewriteSlideHtml(html, rel) {
    let hasKit = false;
    let hasMotion = false;
    const hitRules = inlineSafeScript(S.hitRules);
    const deckKit = inlineSafeScript(S.deckKit);
    const editorMotion = inlineSafeScript(S.editorMotion);
    const combinedKit = hitRules + '\n' + deckKit;
    // Replace app-injected kit references in place so following inline scripts can still use Deck.
    let src = String(html).replace(/<script\b[^>]*>\s*<\/script>/gi, (tag) => {
      const m = /\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
      if (!m) return tag;
      const ref = (m[1] != null ? m[1] : m[2]) || '';
      const clean = ref.split('?')[0].split('#')[0].replace(/\\/g, '/');
      const low = clean.toLowerCase();
      if (low.endsWith('/deck-kit.js') || low === 'deck-kit.js') {
        hasKit = true;
        return '<script>' + combinedKit + CLOSE;
      }
      if (low.endsWith('/hit-rules.js') || low === 'hit-rules.js') return '<script>' + hitRules + CLOSE;
      if (low.endsWith('/editor-motion.js') || low === 'editor-motion.js') return '<script>' + editorMotion + CLOSE;
      // Ordinary local scripts become blob URLs too (they are protected from the generic
      // markup pass below, so rewrite their src here while we can still see the tag).
      const dep = resolveRef(ref, rel);
      if (dep && rawUrls.has(dep)) {
        return tag.replace(/\bsrc\s*=\s*(?:"[^"]*"|'[^']*')/i, 'src="' + rawUrls.get(dep) + refSuffix(ref) + '"');
      }
      return tag;
    });

    // Protect all scripts from markup rewriting.
    const scripts = [];
    src = src.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, (block) => {
      const key = '\u0000PDS' + scripts.length + '\u0000';
      scripts.push(block);
      return key;
    });

    // <style> blocks
    src = src.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (m, a, b, c) => a + rewriteCssRefs(b, rel) + c);
    // inline style attributes
    src = src.replace(/\bstyle\s*=\s*("([^"]*)"|'([^']*)')/gi, (m, q, dq, sq) => {
      const v = dq != null ? dq : sq;
      if (!/url\s*\(|@import/i.test(v)) return m;
      return 'style=' + JSON.stringify(rewriteCssRefs(v, rel));
    });
    // URL attributes
    src = src.replace(/\b(src|href|poster|data-src|data-background|data-background-image|xlink:href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi, (m, attr, dq, sq, uq) => {
      const ref = dq != null ? dq : (sq != null ? sq : uq);
      const dep = resolveRef(ref, rel);
      if (!dep || !rawUrls.has(dep)) return m;
      if (files[dep] && files[dep].isSlide) return m;
      return attr + '="' + rawUrls.get(dep) + refSuffix(ref) + '"';
    });
    // srcset
    src = src.replace(/\bsrcset\s*=\s*("([^"]*)"|'([^']*)')/gi, (m, q, dq, sq) => {
      const v = dq != null ? dq : sq;
      return 'srcset=' + JSON.stringify(rewriteSrcset(v, rel, rel));
    });
    // restore scripts
    for (let i = 0; i < scripts.length; i++) src = src.split('\u0000PDS' + i + '\u0000').join(scripts[i]);

    if (!hasKit) src += '\n<script>' + combinedKit + CLOSE + '\n';
    if (!hasMotion && /data-pd-effect\s*=/.test(html)) src += '\n<script>' + editorMotion + CLOSE + '\n';
    src += '\n<script>' + KEY_FORWARD + CLOSE + '\n';
    return src;
  }

  function prepareSlides() {
    for (const s of deck.slides || []) {
      if (!s || !s.rel) continue;
      const text = textOf(s.rel);
      if (text == null) continue;
      slideDocs.set(s.rel, rewriteSlideHtml(text, s.rel));
    }
  }

  /* ---------- payload ---------- */
  async function decodePayload(b64) {
    const bytes = bytesOf(String(b64 || '').replace(/\s+/g, ''));
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('当前浏览器不支持 DecompressionStream（gzip）；请使用新版 Chrome / Edge / Firefox / Safari 打开。');
    }
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return JSON.parse(await new Response(stream).text());
  }

  /* ---------- stage & layers ---------- */
  const stage = $('stage');
  const layers = [];
  let active = 0;
  let pending = null;
  let seqCounter = 0;
  const state = { idx: 0, step: 0, ended: false };
  let resolveReady;
  const ready = new Promise((r) => { resolveReady = r; });

  function makeLayer() {
    const wrap = document.createElement('div');
    wrap.className = 'pd-layer';
    wrap.hidden = true;
    const box = document.createElement('div');
    box.className = 'pd-box';
    const frame = document.createElement('iframe');
    frame.className = 'pd-frame';
    frame.setAttribute('allow', 'autoplay; fullscreen');
    frame.setAttribute('allowfullscreen', '');
    frame.setAttribute('scrolling', 'no');
    frame.setAttribute('title', '幻灯片');
    box.appendChild(frame);
    wrap.appendChild(box);
    stage.insertBefore(wrap, $('pdBlack'));
    const layer = { wrap, box, frame, rel: '', loaded: false, token: 0 };
    frame.addEventListener('load', () => onFrameLoad(layer));
    layers.push(layer);
    return layer;
  }

  function resetLayerStyle(wrap) {
    wrap.style.visibility = '';
    wrap.style.zIndex = '';
    wrap.style.transform = '';
    wrap.style.opacity = '';
    wrap.style.filter = '';
    try { wrap.getAnimations().forEach((a) => { try { a.cancel(); } catch (e) { } }); } catch (e) { }
  }
  function hideLayer(l) {
    resetLayerStyle(l.wrap);
    l.wrap.hidden = true;
    l.wrap.classList.remove('on');
  }

  function fit() {
    if (!deck) return;
    const r = stage.getBoundingClientRect();
    const dw = Number(deck.width) || 1280;
    const dh = Number(deck.height) || 720;
    if (!r.width || !r.height) return;
    const s = Math.min(r.width / dw, r.height / dh);
    const w = dw * s;
    const h = dh * s;
    const tx = (r.width - w) / 2;
    const ty = (r.height - h) / 2;
    for (const l of layers) {
      l.box.style.width = dw + 'px';
      l.box.style.height = dh + 'px';
      l.box.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + s + ')';
    }
  }
  window.addEventListener('resize', fit);
  document.addEventListener('fullscreenchange', () => setTimeout(fit, 60));

  function sendStepTo(layer) {
    if (!deck || !layer || !layer.frame.contentWindow) return;
    const slide = deck.slides[state.idx] || {};
    try {
      layer.frame.contentWindow.postMessage({
        type: 'pd:step', step: state.step || 0, total: slide.steps || 0, index: state.idx + 1, interactive: !!slide.interactive,
      }, '*');
    } catch (e) { }
  }
  function sendStep() { sendStepTo(layers[active]); }

  function loadSlideInto(layer, idx) {
    const slide = deck.slides[idx];
    layer.rel = slide.rel;
    layer.loaded = false;
    layer.token += 1;
    const doc = slideDocs.get(slide.rel);
    if (doc == null) {
      layer.frame.srcdoc = '<!doctype html><meta charset="utf-8"><body style="background:#000;color:#f88;font:16px sans-serif;padding:40px">缺少页面内容：' + htmlEsc(slide.rel) + '</body>';
    } else {
      layer.frame.srcdoc = doc;
    }
  }

  function onFrameLoad(layer) {
    layer.loaded = true;
    if (resolveReady) {
      const sp = $('pdSplash');
      if (sp) sp.hidden = true;
      resolveReady();
      resolveReady = null;
    }
    if (pending && pending.inc === layer && pending.phase === 'loading') {
      beginAnimation(pending);
      return;
    }
    if (!pending && layer === layers[active]) {
      sendStepTo(layer);
      fit();
    }
  }

  function beginAnimation(p) {
    if (pending !== p) return;
    p.phase = 'anim';
    p.inc.wrap.style.visibility = '';
    p.inc.wrap.style.zIndex = '2';
    p.out.wrap.style.zIndex = '1';
    p.inc.wrap.classList.add('on');
    sendStepTo(p.inc);
    const T = window.PDTransitions;
    const cfg = p.cfg || { type: 'none', duration: 0.5, easing: 'ease-out' };
    if (!T || !cfg || cfg.type === 'none') { finishPendingNow(); return; }
    const ctl = T.play({ incoming: p.inc.wrap, outgoing: p.out.wrap, type: cfg.type, duration: cfg.duration, easing: cfg.easing, reverse: p.reverse });
    p.ctl = ctl;
    ctl.done.then(() => {
      if (pending !== p) return;
      pending = null;
      resetLayerStyle(p.inc.wrap);
      resetLayerStyle(p.out.wrap);
      p.out.wrap.hidden = true;
      p.out.wrap.classList.remove('on');
      p.inc.wrap.hidden = false;
      p.inc.wrap.classList.add('on');
      active = layers.indexOf(p.inc);
      sendStepTo(p.inc);
      updateChrome();
      fit();
    });
  }

  function finishPendingNow() {
    if (!pending) return;
    const p = pending;
    pending = null;
    if (p.ctl) { try { p.ctl.cancel(); } catch (e) { } }
    resetLayerStyle(p.inc.wrap);
    resetLayerStyle(p.out.wrap);
    p.out.wrap.hidden = true;
    p.out.wrap.classList.remove('on');
    p.out.wrap.style.zIndex = '';
    p.inc.wrap.hidden = false;
    p.inc.wrap.classList.add('on');
    p.inc.wrap.style.visibility = '';
    p.inc.wrap.style.zIndex = '';
    active = layers.indexOf(p.inc);
    sendStepTo(p.inc);
    updateChrome();
  }

  function showSlide(index, reverse, animate) {
    index = Math.max(0, Math.min(deck.slides.length - 1, index));
    state.ended = false;
    $('pdEnd').hidden = true;
    const slide = deck.slides[index];
    const T = window.PDTransitions;
    const rawCfg = slide.transition || deck.transition;
    const cfg = T ? T.normalize(rawCfg) : { type: 'none', duration: 0.5, easing: 'ease-out' };
    const out = layers[active];
    if (!animate || !out.loaded || !cfg || cfg.type === 'none') {
      const lay = out;
      resetLayerStyle(lay.wrap);
      lay.wrap.hidden = false;
      lay.wrap.classList.add('on');
      loadSlideInto(lay, index);
      updateChrome();
      fit();
      return;
    }
    const inc = layers[1 - layers.indexOf(out)];
    resetLayerStyle(out.wrap);
    resetLayerStyle(inc.wrap);
    inc.wrap.hidden = false;
    inc.wrap.style.visibility = 'hidden';
    inc.wrap.style.zIndex = '2';
    out.wrap.style.zIndex = '1';
    const p = { seq: ++seqCounter, inc, out, cfg, reverse: !!reverse, phase: 'loading', ctl: null };
    pending = p;
    loadSlideInto(inc, index);
    updateChrome();
    fit();
  }

  /* ---------- navigation ---------- */
  function updateChrome() {
    const total = deck ? deck.slides.length : 0;
    const cur = deck ? deck.slides[state.idx] : null;
    $('pdCounter').textContent = total ? (state.idx + 1) + ' / ' + total : '– / –';
    $('pdBar').style.width = total ? (((state.idx + 1) / total) * 100).toFixed(2) + '%' : '0%';
    $('pdPrev').disabled = false;
    const atEnd = state.idx >= total - 1;
    $('pdNext').textContent = atEnd && state.step >= ((cur && cur.steps) || 0) ? '已到末页' : '下一页 ▶';
    if (cur && cur.title) $('pdStatus').textContent = (cur.title || '') + (cur.steps ? ' · 步进 ' + state.step + '/' + cur.steps : '');
    else $('pdStatus').textContent = '';
    $('pdEnd').hidden = !state.ended;
  }

  function next() {
    if (!deck) return;
    if (pending) finishPendingNow();
    if (state.ended) return;
    const slide = deck.slides[state.idx];
    const steps = (slide && slide.steps) || 0;
    if (state.step < steps) {
      state.step += 1;
      sendStep();
      updateChrome();
      return;
    }
    if (state.idx < deck.slides.length - 1) {
      state.idx += 1;
      const ns = deck.slides[state.idx];
      state.step = ns && ns.steps ? 1 : 0;
      showSlide(state.idx, false, true);
      return;
    }
    state.ended = true;
    updateChrome();
  }

  function prev() {
    if (!deck) return;
    if (pending) finishPendingNow();
    if (state.ended) {
      state.ended = false;
      $('pdEnd').hidden = true;
      updateChrome();
      return;
    }
    if (state.step > 0) {
      state.step -= 1;
      sendStep();
      updateChrome();
      return;
    }
    if (state.idx > 0) {
      state.idx -= 1;
      const ps = deck.slides[state.idx];
      state.step = ps && ps.steps ? ps.steps : 0;
      showSlide(state.idx, true, true);
      return;
    }
    updateChrome();
  }

  function goTo(index1) {
    if (!deck) return;
    if (pending) finishPendingNow();
    const idx = Math.max(0, Math.min(deck.slides.length - 1, (Number(index1) || 1) - 1));
    const reverse = idx < state.idx;
    state.idx = idx;
    state.step = deck.slides[idx].steps ? 1 : 0;
    state.ended = false;
    showSlide(idx, reverse, true);
  }

  function restart() {
    if (!deck) return;
    if (pending) finishPendingNow();
    state.ended = false;
    $('pdEnd').hidden = true;
    state.idx = 0;
    state.step = deck.slides[0].steps ? 1 : 0;
    showSlide(0, true, false);
  }

  function toggleBlack() {
    const b = $('pdBlack');
    b.hidden = !b.hidden;
  }
  function toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => { });
    else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => { });
  }

  function onKey(key) {
    if (!deck) return;
    if (key === 'ArrowRight' || key === 'PageDown' || key === ' ' || key === 'Spacebar') next();
    else if (key === 'ArrowLeft' || key === 'PageUp') prev();
    else if (key === 'Home') goTo(1);
    else if (key === 'End') {
      if (pending) finishPendingNow();
      state.idx = deck.slides.length - 1;
      state.step = deck.slides[state.idx].steps ? 1 : 0;
      showSlide(state.idx, false, false);
    }
    else if (key === 'f' || key === 'F') toggleFullscreen();
    else if (key === 'b' || key === 'B') toggleBlack();
  }

  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.defaultPrevented) return;
    if (['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'PageDown', 'PageUp', ' ', 'Spacebar', 'Enter', 'Home', 'End', 'f', 'F', 'b', 'B'].indexOf(e.key) < 0) return;
    e.preventDefault();
    onKey(e.key);
  });

  window.addEventListener('message', (e) => {
    const d = e.data;
    if (!d || typeof d !== 'object') return;
    if (d.type === 'pd:key') { onKey(String(d.key || '')); return; }
    if (d.type === 'pd:next') { next(); return; }
    if (d.type === 'pd:prev') { prev(); return; }
    if (d.type === 'pd:nav' && Number.isFinite(d.index)) { goTo(d.index); return; }
    if (d.type === 'pd:ready') {
      const layer = layers.find((l) => l.frame.contentWindow === e.source);
      if (layer) sendStepTo(layer);
    }
  });

  /* ---------- boot ---------- */
  async function boot() {
    const payload = $('pd-payload').textContent || '';
    $('pdTitle').textContent = document.title;
    let bundle;
    try {
      bundle = await decodePayload(payload);
      if (!bundle || bundle.format !== 'presenterdeck-single' || !bundle.deck) throw new Error('载荷格式不正确');
      deck = bundle.deck;
      files = bundle.files || {};
      if (!deck.slides || !deck.slides.length) throw new Error('没有任何幻灯片');
      document.title = deck.title || document.title;
      $('pdTitle').textContent = deck.title || 'PresenterDeck';
    } catch (err) {
      const text = $('pdSplashText');
      text.textContent = '无法打开这个单文件演示：' + (err && err.message ? err.message : String(err));
      const sp = document.querySelector('.pd-spinner');
      if (sp) sp.style.display = 'none';
      throw err;
    }
    buildAssetUrls();
    prepareSlides();
    makeLayer();
    makeLayer();
    fit();
    state.idx = 0;
    state.step = deck.slides[0].steps ? 1 : 0;
    const lay = layers[0];
    resetLayerStyle(lay.wrap);
    lay.wrap.hidden = false;
    lay.wrap.classList.add('on');
    loadSlideInto(lay, 0);
    updateChrome();
  }

  // buttons
  document.addEventListener('DOMContentLoaded', () => {
    $('pdPrev').addEventListener('click', prev);
    $('pdNext').addEventListener('click', next);
    $('pdFull').addEventListener('click', toggleFullscreen);
    $('pdRestart').addEventListener('click', restart);
    $('pdBlack').addEventListener('click', toggleBlack);
    boot().catch((err) => { console.error(err); });
  });

  window.PDViewer = {
    ready,
    next,
    prev,
    goTo,
    restart,
    state: () => ({ index: state.idx + 1, step: state.step, total: deck ? deck.slides.length : 0, ended: state.ended, animating: !!pending, title: deck ? deck.title : '' }),
    info: () => ({ format: 'presenterdeck-single', title: deck ? deck.title : '', width: deck ? deck.width : 0, height: deck ? deck.height : 0, files: Object.keys(files).length }),
  };
})();
