'use strict';
const $ = (s) => document.querySelector(s);
let session = null;
let slideMsg = null;
let lastFrame = null;
let timerBase = 0;      // ms accumulated before current run
let timerStart = 0;     // Date.now() when running
let timerRunning = false;
let interactOn = false;
let interactManual = false;

function fmt(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return (h ? String(h).padStart(2, '0') + ':' : '') + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
}

function tick() {
  const now = new Date();
  $('#clock').textContent = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
  const elapsed = timerBase + (timerRunning ? Date.now() - timerStart : 0);
  $('#timer').textContent = fmt(elapsed);
}

function fitFrame(wrap, iframe, dw, dh) {
  if (!wrap || !iframe || !dw || !dh) return;
  const r = wrap.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const s = Math.min(r.width / dw, r.height / dh);
  const w = dw * s, h = dh * s;
  iframe.style.width = dw + 'px';
  iframe.style.height = dh + 'px';
  iframe.style.transform = `translate(${(r.width - w) / 2}px, ${(r.height - h) / 2}px) scale(${s})`;
}

function applyNotesFont() {
  const size = (session && session.settings && session.settings.notesFontSize) || 20;
  document.documentElement.style.setProperty('--notes-font', size + 'px');
}

  function setInteract(on, auto) {
    // a manual toggle wins over the automatic per-slide default
    if (auto && interactManual) return;
    if (!auto) interactManual = true;
    interactOn = !!on;
    document.body.classList.toggle('pad-interact', interactOn);
    const layer = $('#uiLayer');
    if (layer) layer.hidden = !interactOn;
    const hint = document.querySelector('.padbar-hint');
    if (hint) hint.textContent = interactOn
      ? '交互模式：预览里可直接点按钮/标签页/画布，点空白处翻页'
      : '点一次开启，再点一次关闭；开“交互”后预览里可以直接点按钮';
    const b = document.querySelector('#padbar button[data-act=interact]');
    if (b) b.classList.toggle('on', interactOn);
    try { if (typeof markTools === 'function') markTools(); } catch (e) { }
  }


function repostStep(frame, step, interactive) {
  try {
    const s = session && session.session;
    const total = (slideMsg && slideMsg.slide && slideMsg.slide.steps) || (s && s.steps) || 0;
    if (frame && frame.contentWindow) frame.contentWindow.postMessage({ type: 'pd:step', step: step || 0, total: total, interactive: !!interactive }, '*');
  } catch (e) { }
}

$('#curFrame').addEventListener('load', () => {
  const s = session && session.session;
  const cur = slideMsg && slideMsg.slide;
  repostStep($('#curFrame'), s && s.kind === 'html' ? (s.step || 0) : 0, cur && cur.interactive);
});
$('#nextFrame').addEventListener('load', () => {
  const s = session && session.session;
  const n = s && s.deck && s.deck.slides ? s.deck.slides[(s.index || 1)] : null;
  repostStep($('#nextFrame'), n && n.steps ? 1 : 0, n && n.interactive);
});

let mirrorOnly = false;

function render() {
  if (!session) return;
  const s = session.session;
  mirrorOnly = !!(session && session.settings && session.settings.interactMirrorOnly);
  window.__pdMirrorOnly = mirrorOnly;
  if (!s) {
    $('#thumbsCard').hidden = true;
    $('#stageBadge').hidden = false;
    $('#stageBadge').textContent = '演示尚未开始';
    return;
  }
  applyNotesFont();
  const ended = !!s.ended;
  $('#nextCard').hidden = ended;
  const eo = document.getElementById('endOverlay');
  if (eo) eo.hidden = !ended;
  const nb = document.getElementById('nextBtn');
  if (nb) nb.textContent = ended ? '退出放映' : '下一页 ▶';
  const nw = document.getElementById('nextWrap');
  if (nw) nw.hidden = ended || $('#nextImg').hidden;
  const isPpt = s.kind === 'ppt';
  const curSlide = !isPpt && s.deck && s.deck.slides ? s.deck.slides[(s.index || 1) - 1] : null;
  const flag = curSlide && curSlide.interactive ? ' · 可交互' : (curSlide && curSlide.fullscreen ? ' · 强调页' : '');
  if (!isPpt) {
    if (curSlide && curSlide.interactive) setInteract(true, true);
    else if (curSlide) setInteract(false, true);
  }
  $('#kindTag').textContent = (isPpt ? 'PPT' : (s.kind === 'pdf' ? 'PDF' : 'HTML')) + flag;
  $('#deckTitle').textContent = isPpt ? (s.file || '').split(/[\\/]/).pop() : (s.deck.title || '网页演示');
  const total = isPpt ? s.slides : (s.total || (s.deck.slides || []).length);
  const swapBtn = document.querySelector('button[data-act="swap"]');
  if (swapBtn) {
    const single = !!(session.layout && session.layout.singleScreen);
    swapBtn.disabled = single;
    swapBtn.title = single ? '只有一块屏，没有可交换的屏幕' : '交换观众屏和演讲者屏';
  }
  const page = isPpt ? s.position : s.index;
  $('#page').textContent = page + ' / ' + total;

  if (isPpt) {
    $('#curImg').hidden = false;
    $('#curWrap').hidden = true;
    $('#nextWrap').hidden = true;
    $('#nextImg').hidden = false;
    const notes = (s.notes || [])[page - 1];
    $('#notes').textContent = notes || '（这一页没有备注）';
    $('#stepInd').textContent = '';
    loadThumbs(s);
    if (lastFrame) { $('#curImg').src = lastFrame; $('#stageBadge').hidden = true; }
    // next slide preview
    if (page + 1 <= s.slides) pd.thumb(page + 1).then((d) => { if (d) $('#nextImg').src = d; });
    else $('#nextImg').removeAttribute('src');
  } else {
    $('#curImg').hidden = true;
    $('#curWrap').hidden = false;
    $('#nextImg').hidden = true;
    $('#nextWrap').hidden = false;
    const slides = s.deck.slides || [];
    const cur = slides[page - 1];
    $('#notes').textContent = (cur && cur.notes) || '（这一页没有备注）';
    const steps = cur ? (cur.steps || 0) : 0;
    $('#stepInd').textContent = steps ? `页内步骤 ${s.step || 0} / ${steps}` : '';
    loadDeckThumbs(s);
    if (slideMsg && slideMsg.url) {
      const curFrame = $('#curFrame');
      if (curFrame.dataset.url !== slideMsg.url) {
        curFrame.dataset.url = slideMsg.url;
        curFrame.src = slideMsg.url;
      } else {
        try {
          curFrame.contentWindow.postMessage({ type: 'pd:step', step: (s && s.step) || 0, total: (slideMsg && slideMsg.steps) || 0, interactive: !!(cur && cur.interactive) }, '*');
        } catch (e) { }
      }
      $('#stageBadge').hidden = true;
    }
    const nextFrame = $('#nextFrame');
    const nextUrl = slideMsg && slideMsg.nextUrl;
    if (nextUrl) {
      if (nextFrame.dataset.url !== nextUrl) { nextFrame.dataset.url = nextUrl; nextFrame.src = nextUrl; }
      $('#nextWrap').hidden = false;
    } else {
      nextFrame.removeAttribute('src');
      nextFrame.dataset.url = '';
    }
    requestAnimationFrame(() => {
      fitFrame($('#curWrap'), $('#curFrame'), s.deck.width, s.deck.height);
      fitFrame($('#nextWrap'), $('#nextFrame'), s.deck.width, s.deck.height);
    });
  }
  $('#pauseBtn').disabled = false;
  // 结束页：右上「下一页」预览没意义，别留个空白框
  if (ended) {
    const nc = document.getElementById('nextCard');
    if (nc) nc.hidden = true;
    const nw = document.getElementById('nextWrap');
    if (nw) nw.hidden = true;
    const ni = document.getElementById('nextImg');
    if (ni) { ni.hidden = true; }
  }
}

function deckThumbKey(s) {
  const deck = s.deck || {};
  return 'deck|' + (deck.workFolder || deck.sourceFile || deck.title || '') + '|' + (Number(s.total) || 0);
}

// 一行总览：先为每一页建好可点击的占位项，缩略图到达后再逐张填充。
function ensureThumbStrip(kind, total, key) {
  const card = $('#thumbsCard');
  const strip = $('#thumbs');
  if (!card || !strip) return null;
  total = Number(total) || 0;
  if (!total) {
    card.hidden = true;
    strip.innerHTML = '';
    strip.dataset.key = ''; strip.dataset.kind = ''; strip.dataset.total = '0';
    return null;
  }
  card.hidden = false;
  if (strip.dataset.key === key && strip.dataset.kind === kind && strip.dataset.total === String(total)) return strip;
  strip.dataset.key = key;
  strip.dataset.kind = kind;
  strip.dataset.total = String(total);
  strip.innerHTML = '';
  strip.scrollLeft = 0;
  const frag = document.createDocumentFragment();
  for (let i = 1; i <= total; i++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'page-thumb';
    btn.dataset.page = String(i);
    btn.title = '跳到第 ' + i + ' 页';
    btn.setAttribute('aria-label', '第 ' + i + ' 页，点击跳转');
    const placeholder = document.createElement('span');
    placeholder.className = 'thumb-placeholder';
    placeholder.setAttribute('aria-hidden', 'true');
    placeholder.textContent = String(i);
    const no = document.createElement('span');
    no.className = 'page-no';
    no.setAttribute('aria-hidden', 'true');
    no.textContent = String(i);
    btn.append(placeholder, no);
    btn.addEventListener('click', () => {
      if (strip.dataset.kind === 'ppt') pd.pptGoto(i); else pd.htmlGoto(i);
    });
    frag.appendChild(btn);
  }
  strip.appendChild(frag);
  return strip;
}

function setThumbImage(page, src, kind) {
  if (!src) return;
  const strip = $('#thumbs');
  if (!strip || strip.dataset.kind !== kind) return;
  const btn = strip.querySelector('.page-thumb[data-page="' + page + '"]');
  if (!btn) return;
  let img = btn.querySelector('img');
  if (!img) {
    img = document.createElement('img');
    img.alt = '';
    img.draggable = false;
    img.addEventListener('load', () => btn.classList.add('loaded'));
    img.addEventListener('error', () => btn.classList.remove('loaded'));
    btn.prepend(img);
  }
  if (img.src !== src) img.src = src;
  if (img.complete && img.naturalWidth > 0) btn.classList.add('loaded');
}

function applyDeckThumbList(strip, key, list) {
  if (!strip || strip.dataset.key !== key || strip.dataset.kind !== 'deck' || !Array.isArray(list)) return;
  if (!list.length) {
    // 重新载入/热更新后从干净的占位开始，避免把旧稿的缩略图留在新稿上。
    strip.querySelectorAll('.page-thumb img').forEach((img) => img.remove());
    strip.querySelectorAll('.page-thumb.loaded').forEach((btn) => btn.classList.remove('loaded'));
    return;
  }
  list.forEach((d, i) => { if (d) setThumbImage(i + 1, d, 'deck'); });
}

function loadThumbs(s) {
  const total = Number(s.slides) || 0;
  const key = 'ppt|' + (s.file || '') + '|' + (s.startedAt || '') + '|' + total;
  const strip = ensureThumbStrip('ppt', total, key);
  if (!strip) { highlightThumb(0); return; }
  highlightThumb(s.position);
  for (let i = 1; i <= total; i++) {
    const btn = strip.querySelector('.page-thumb[data-page="' + i + '"]');
    if (!btn || btn.dataset.fetching === '1' || btn.dataset.fetched === '1') continue;
    btn.dataset.fetching = '1';
    Promise.resolve(pd.thumb(i)).then((d) => {
      delete btn.dataset.fetching;
      if (!d) return; // 缩略图稍后才生成，下次状态更新再取
      btn.dataset.fetched = '1';
      if (strip.dataset.key !== key) return;
      setThumbImage(i, d, 'ppt');
    }).catch(() => { delete btn.dataset.fetching; });
  }
}

async function loadDeckThumbs(s) {
  const total = Number(s.total) || (s.deck && s.deck.slides ? s.deck.slides.length : 0) || 0;
  const key = deckThumbKey(s);
  const strip = ensureThumbStrip('deck', total, key);
  if (!strip) { highlightThumb(0); return; }
  highlightThumb(s.index);
  let list = null;
  try { list = await pd.deckThumbs(); } catch { list = null; }
  applyDeckThumbList(strip, key, list);
}

function highlightThumb(pos) {
  const strip = $('#thumbs');
  if (!strip) return;
  const page = Number(pos) || 0;
  let active = null;
  strip.querySelectorAll('.page-thumb').forEach((btn) => {
    const on = Number(btn.dataset.page) === page;
    btn.classList.toggle('active', on);
    if (on) { btn.setAttribute('aria-current', 'page'); active = btn; } else btn.removeAttribute('aria-current');
  });
  const total = strip.querySelectorAll('.page-thumb').length;
  const label = $('#thumbsPos');
  if (label) label.textContent = total ? page + ' / ' + total : '';
  if (active) {
    const sr = strip.getBoundingClientRect();
    const ar = active.getBoundingClientRect();
    if (sr.width && ar.width) {
      const target = strip.scrollLeft + (ar.left - sr.left) - (strip.clientWidth - ar.width) / 2;
      strip.scrollLeft = Math.max(0, Math.min(target, Math.max(0, strip.scrollWidth - strip.clientWidth)));
    }
  }
  refreshThumbScrollButtons();
}

function refreshThumbScrollButtons() {
  const strip = $('#thumbs');
  if (!strip) return;
  const back = $('#thumbsBack'), fwd = $('#thumbsFwd');
  const max = Math.max(0, strip.scrollWidth - strip.clientWidth);
  if (back) back.disabled = max < 1 || strip.scrollLeft <= 1;
  if (fwd) fwd.disabled = max < 1 || strip.scrollLeft >= max - 1;
}

function scrollThumbs(dir) {
  const strip = $('#thumbs');
  if (!strip) return;
  const distance = Math.max(140, Math.round(strip.clientWidth * 0.72));
  if (typeof strip.scrollBy === 'function') strip.scrollBy({ left: dir * distance, behavior: 'smooth' });
  else strip.scrollLeft += dir * distance;
}

(function initThumbStripControls() {
  const strip = $('#thumbs');
  if (!strip) return;
  const back = $('#thumbsBack'), fwd = $('#thumbsFwd');
  if (back) back.addEventListener('click', () => scrollThumbs(-1));
  if (fwd) fwd.addEventListener('click', () => scrollThumbs(1));
  strip.addEventListener('scroll', refreshThumbScrollButtons, { passive: true });
  strip.addEventListener('wheel', (e) => {
    if (e.ctrlKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
    if (strip.scrollWidth <= strip.clientWidth) return;
    e.preventDefault();
    strip.scrollLeft += e.deltaY;
  }, { passive: false });
})();

if (window.pd && pd.onDeckThumbs) {
  pd.onDeckThumbs((payload) => {
    if (!session || !session.session) return;
    const s = session.session;
    if (s.kind === 'ppt') return;
    const strip = $('#thumbs');
    const key = deckThumbKey(s);
    if (!strip || strip.dataset.key !== key) { loadDeckThumbs(s); return; }
    const list = payload && Array.isArray(payload.list) ? payload.list : payload;
    applyDeckThumbList(strip, key, list);
  });
}

function bind() {
  var pad = document.getElementById('inkPad');
  var padCtx = pad ? pad.getContext('2d') : null;
  var padMode = 'none';
  var padHasInk = false;
  var padDown = false;
  var padLast = null;
  var lastLaser = 0;
  $('#nextBtn').onclick = async () => {
    if (!session || !session.session) return;
    await pd.next();
  };
  $('#prevBtn').onclick = async () => {
    if (!session || !session.session) return;
    await pd.prev();
  };
  $('#stopBtn').onclick = () => pd.stop();
  $('#audienceBtn').onclick = () => pd.focusAudience();
  $('#pauseBtn').onclick = () => {
    if (timerRunning) {
      timerBase += Date.now() - timerStart;
      timerRunning = false;
      $('#pauseBtn').textContent = '继续计时';
    } else {
      timerStart = Date.now();
      timerRunning = true;
      $('#pauseBtn').textContent = '暂停计时';
    }
  };
  function markTools() {
    document.querySelectorAll('#padbar button[data-act]').forEach((b) => {
      const a = b.dataset.act;
      b.classList.toggle('on', (a === 'ink' && padMode === 'ink') || (a === 'laser' && padMode === 'laser') ||
        (a === 'black' && padMode === 'black') || (a === 'interact' && interactOn));
    });
  }

  function applyTool(act) {
    if (act === 'swap') {
      if (session && session.layout && session.layout.singleScreen) return;
      pd.swapScreens();
      return;
    }
    if (act === 'clear') {
      bodyPadClear();
      pd.overlay('clear');
      setPad('none');
      markTools();
      return;
    }
    if (act === 'interact') {
      setInteract(!interactOn, false);
      return;
    }
    const next = padMode === act ? 'none' : act;
    setPad(next);
    markTools();
  }

  window.pdTool = (act) => { try { applyTool(act); return 'ok:' + padMode; } catch (e) { window.__lastErr = String(e && e.message || e); console.error('tool', e); return 'ERR ' + window.__lastErr; } };
  document.querySelectorAll('#padbar button[data-act]').forEach((b) => {
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      window.pdTool(b.dataset.act);
    });
  });
  markTools();

  const nextZone = ['#nextWrap', '#notes', '#thumbsWrap'];
  nextZone.forEach((sel) => {
    const el = $(sel);
    if (!el) return;
    el.style.cursor = 'pointer';
    el.addEventListener('click', () => {
      if (!session || !session.session) return;
      pd.next();
    });
  });

  function frameEl(px, py) {
    try {
      const f = $('#curFrame');
      const doc = f && f.contentDocument;
      if (!doc || !f.contentWindow) return null;
      const win = f.contentWindow;
      const el = doc.elementFromPoint(px * win.innerWidth, py * win.innerHeight);
      return { f, doc, win, el };
    } catch (e) { return null; }
  }

  function applyLocalClick(px, py) {
    const hit = frameEl(px, py);
    if (!hit || !hit.el) return;
    if (hit.el !== hit.doc.documentElement && hit.el !== hit.doc.body) {
      try { hit.el.click(); } catch (e) { }
    }
  }

  function slideInteractive() {
    const s2 = session && session.session;
    if (!s2 || s2.kind !== 'html' || !s2.deck || !s2.deck.slides) return false;
    const cs = s2.deck.slides[(s2.index || 1) - 1];
    return !!(cs && cs.interactive);
  }

  const uiLayer = $('#uiLayer');
  if (uiLayer) {
    // one session per press: a range never "moves" (value math), a plain element becomes a drag once it moves
    let sess = null;
    const norm = (e) => {
      const f = $('#curFrame');
      const r = f ? f.getBoundingClientRect() : uiLayer.getBoundingClientRect();
      return { x: (e.clientX - r.left) / Math.max(1, r.width), y: (e.clientY - r.top) / Math.max(1, r.height) };
    };
    const forwardClick = (x, y) => { if (interactOn && pd.pageClick) pd.pageClick({ x, y }); };
    const forwardDrag = (x, y, phase) => { if (interactOn && pd.pageDrag) pd.pageDrag({ x, y, phase }); };

    uiLayer.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      if (!session || !session.session) return;
      const { x, y } = norm(e);
      if (x < 0 || x > 1 || y < 0 || y > 1) return;
      const hit = frameEl(x, y);
      const el = hit && hit.el;
      const isRange = !!(el && el.tagName === 'INPUT' && el.type === 'range');
      sess = { mode: isRange ? 'range' : 'drag', x0: x, y0: y, moved: false, downSent: false };
      try { uiLayer.setPointerCapture(e.pointerId); } catch (err) { }
      if (isRange) {
        if (!mirrorOnly && hit) PDInteraction.setRange(el, hit.win, x);
        forwardDrag(x, y, 'start');
      }
    });

    uiLayer.addEventListener('pointermove', (e) => {
      if (!sess) return;
      const { x, y } = norm(e);
      const hit = frameEl(x, y);
      if (sess.mode === 'range') {
        if (hit && hit.el && !mirrorOnly) PDInteraction.setRange(hit.el, hit.win, x);
        forwardDrag(x, y, 'move');
        return;
      }
      if (!sess.moved && (Math.abs(x - sess.x0) + Math.abs(y - sess.y0)) > 0.004) sess.moved = true;
      if (!sess.moved) return;
      if (!sess.downSent) {
        sess.downSent = true;
        forwardDrag(sess.x0, sess.y0, 'start');
        if (!mirrorOnly) {
          const h0 = frameEl(sess.x0, sess.y0);
          if (h0) PDInteraction.pointer(h0.el, 'pointerdown', h0.win, sess.x0, sess.y0, 1);
        }
      }
      forwardDrag(x, y, 'move');
      if (hit && !mirrorOnly) PDInteraction.pointer(hit.el, 'pointermove', hit.win, x, y, 1);
    });

    const endSess = (e) => {
      if (!sess) return;
      const s2 = sess;
      sess = null;
      const { x, y } = norm(e);
      if (s2.mode === 'range') { forwardDrag(x, y, 'end'); return; }
      if (s2.moved) {
        forwardDrag(x, y, 'end');
        if (!mirrorOnly) {
          const hit = frameEl(x, y);
          if (hit) PDInteraction.pointer(hit.el, 'pointerup', hit.win, x, y, 0);
        }
        return;
      }
      forwardClick(x, y);
      // Blank / decorative areas advance one step (the page's own controls were handled above
      // by forwarding the click; they never reach this branch).
      const hit = frameEl(x, y);
      const rules = window.PDHitRules;
      const onControl = !!(hit && hit.el && rules && rules.isInteractiveTarget(hit.doc, hit.win, hit.el, slideInteractive()));
      if (onControl) {
        if (!mirrorOnly) applyLocalClick(x, y);
      } else {
        pd.htmlNext();
      }
    };
    uiLayer.addEventListener('pointerup', endSess);
    uiLayer.addEventListener('pointercancel', endSess);
  }

  // what sits under the pointer inside the preview iframe (used to tell a control from empty canvas)
  function curHitTest(x, y) {
    const f = $('#curFrame');
    if (!f) return null;
    try {
      const doc = f.contentDocument;
      if (!doc) return null;
      return doc.elementFromPoint(x * f.contentWindow.innerWidth, y * f.contentWindow.innerHeight);
    } catch (err) { return null; }
  }
  function isControl(el) {
    if (!el || !el.closest) return false;
    if (window.PDHitRules) return window.PDHitRules.isInteractiveTarget(document, window, el, slideInteractive());
    return !!el.closest('a,button,input,select,textarea,label,summary,[data-action],[data-pd-click],[role="button"]');
  }

  // 结束页：点一下就退出（不受交互/画笔模式影响）
  const endOv = document.getElementById('endOverlay');
  if (endOv) {
    endOv.addEventListener('click', (e) => {
      e.stopPropagation();
      if (session && session.session && session.session.ended) pd.htmlNext();
    });
  }

  const curWrap = $('#curWrap');
  if (curWrap) {
    curWrap.addEventListener('click', (e) => {
      if (!session || !session.session) return;
      if (padMode !== 'none') return;
      if (interactOn) return;              // 交互模式由 uiLayer 接管（控件操作 / 空白翻页）
      // 用 iframe 的 rect 归一化：wrap 里有 letterbox，用 wrap 会让坐标整体偏移
      const fr = $('#curFrame');
      const r = (fr && !fr.hidden ? fr : curWrap).getBoundingClientRect();
      const x = (e.clientX - r.left) / Math.max(1, r.width);
      const y = (e.clientY - r.top) / Math.max(1, r.height);
      if (session.session.kind === 'html') {
        const hit = curHitTest(x, y);
        if (pd.pageClick) pd.pageClick({ x, y });          // 组件在观众屏上也点一下
        if (isControl(hit)) { try { hit.click(); } catch (err) { } }  // 演讲者预览同步
        else pd.htmlNext();                                 // 空白处才翻页
      } else {
        pd.next();
      }
    });
    curWrap.style.cursor = 'pointer';
  }

  /* ---------- drawing / laser from the presenter screen ---------- */


  function sizePad() {
    const r = pad.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.round(r.width * dpr));
    const h = Math.max(1, Math.round(r.height * dpr));
    if (pad.width === w && pad.height === h) { padCtx.setTransform(dpr, 0, 0, dpr, 0, 0); return; }
    // resizing a canvas clears it, so carry the strokes over
    let prev = null;
    try { if (pad.width > 1 && pad.height > 1) prev = pad.toDataURL(); } catch (e) { }
    pad.width = w;
    pad.height = h;
    padCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (prev) {
      const img = new Image();
      img.onload = () => { try { padCtx.drawImage(img, 0, 0, w / dpr, h / dpr); } catch (e) { } };
      img.src = prev;
    }
  }

  function setPad(mode) {
    padMode = mode;
    document.body.classList.toggle('pad-black', mode === 'black');
    document.body.classList.toggle('pad-ink', mode === 'ink');
    document.body.classList.toggle('pad-laser', mode === 'laser');
    if (mode === 'ink' || mode === 'laser') {
      // keep whatever has been drawn: switching tools must not wipe the strokes
      sizePad();
    }
    if (mode === 'black') {
      // a black slide must not flash the previous strokes on the audience screen
      bodyPadClear();
      pd.ink({ type: 'clear' });
    }
    pd.overlay(mode === 'none' ? (padHasInk ? 'ink' : 'clear') : mode);
  }

  function bodyPadClear() {
    padHasInk = false;
    padCtx.save();
    padCtx.setTransform(1, 0, 0, 1, 0, 0);
    padCtx.clearRect(0, 0, pad.width, pad.height);
    padCtx.restore();
  }

  function norm(e) {
    const r = pad.getBoundingClientRect();
    return { x: (e.clientX - r.left) / Math.max(1, r.width), y: (e.clientY - r.top) / Math.max(1, r.height) };
  }

  pad.addEventListener('pointerdown', (e) => {
    if (padMode === 'none') return;
    try { pad.setPointerCapture(e.pointerId); } catch (err) { }
    const p = norm(e);
    if (padMode === 'laser') { pd.ink({ mode: 'laser', x: p.x, y: p.y }); return; }
    padDown = true;
    padLast = p;
    padHasInk = true;
    pd.ink({ mode: 'ink', type: 'start', x: p.x, y: p.y });
  });

  function laserDot(p) {
    let dot = document.getElementById('padDot');
    if (!dot) return;
    dot.style.left = (p.x * 100) + '%';
    dot.style.top = (p.y * 100) + '%';
    dot.classList.add('on');
    clearTimeout(laserDot._t);
    laserDot._t = setTimeout(() => dot.classList.remove('on'), 1500);
  }

  pad.addEventListener('pointerleave', () => {
    const dot = document.getElementById('padDot');
    if (dot) dot.classList.remove('on');
  });

  pad.addEventListener('pointermove', (e) => {
    if (padMode === 'none') return;
    const p = norm(e);
    if (padMode === 'laser') {
      laserDot(p);
      const now = Date.now();
      if (now - lastLaser < 35) return;
      lastLaser = now;
      pd.ink({ mode: 'laser', x: p.x, y: p.y });
      return;
    }
    if (!padDown || !padLast) return;
    const r = pad.getBoundingClientRect();
    padCtx.strokeStyle = '#ff4d4d';
    padCtx.lineWidth = 3;
    padCtx.lineCap = 'round';
    padCtx.beginPath();
    padCtx.moveTo(padLast.x * r.width, padLast.y * r.height);
    padCtx.lineTo(p.x * r.width, p.y * r.height);
    padCtx.stroke();
    padLast = p;
    pd.ink({ mode: 'ink', type: 'move', x: p.x, y: p.y });
  });

  const padUp = () => {
    if (padDown) { padDown = false; padLast = null; pd.ink({ mode: 'ink', type: 'end', x: 0, y: 0 }); }
  };
  pad.addEventListener('pointerup', padUp);
  pad.addEventListener('pointercancel', padUp);

  window.addEventListener('resize', () => { if (padMode !== 'none') sizePad(); });

  pd.onState((s) => {
    const prev = session && session.session;
    session = s;
    if (!timerRunning && prev == null && s.session) {
      timerBase = 0; timerStart = s.session.startedAt || Date.now(); timerRunning = true;
    }
    if (s.session && !s.session.kind) { /* noop */ }
    if (!s.session && timerRunning) { timerRunning = false; timerBase = 0; }
    render();
    if (s.session && s.session.kind === 'ppt') highlightThumb(s.session.position);
  });
  pd.onSlide((m) => { slideMsg = m; render(); });
  pd.onFrame((f) => {
    lastFrame = f.dataUrl;
    if (session && session.session && session.session.kind === 'ppt') {
      $('#curImg').src = lastFrame;
      $('#stageBadge').hidden = true;
    }
  });
  window.addEventListener('resize', () => {
    refreshThumbScrollButtons();
    if (session && session.session) {
      const s = session.session;
      highlightThumb(s.kind === 'ppt' ? s.position : s.index);
    }
    if (session && session.session && session.session.kind === 'html') {
      fitFrame($('#curWrap'), $('#curFrame'), session.session.deck.width, session.session.deck.height);
      fitFrame($('#nextWrap'), $('#nextFrame'), session.session.deck.width, session.session.deck.height);
    }
  });
}

setInterval(tick, 250);
tick();
bind();
pd.presenterReady();
