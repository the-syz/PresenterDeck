'use strict';
const stage = document.getElementById('stage');
const frame = document.getElementById('slideFrame');
const idle = document.getElementById('idle');
const endCard = document.getElementById('endCard');

let msg = null;
let deckSize = { width: 1280, height: 720 };
let postedStepFor = null;

function fit() {
  const r = stage.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const s = Math.min(r.width / deckSize.width, r.height / deckSize.height);
  const w = deckSize.width * s, h = deckSize.height * s;
  frame.style.width = deckSize.width + 'px';
  frame.style.height = deckSize.height + 'px';
  frame.style.transform = `translate(${(r.width - w) / 2}px, ${(r.height - h) / 2}px) scale(${s})`;
}

function postStep() {
  if (!msg) return;
  const slide = msg.slide || {};
  frame.contentWindow && frame.contentWindow.postMessage({
    type: 'pd:step', step: msg.step || 0, total: slide.steps || 0, index: msg.index,
  }, '*');
}

function show(m) {
  msg = m;
  deckSize = { width: m.width || 1280, height: m.height || 720 };
  // 结束页：盖住幻灯片，再按一次「下一页」由主进程退出放映
  if (m.ended) {
    endCard.classList.add('on');
    idle.hidden = true;
    frame.hidden = true;
    return;
  }
  endCard.classList.remove('on');
  if (!m.url) return;
  idle.hidden = true;
  frame.hidden = false;
  const url = m.url + (m.url.indexOf('?') >= 0 ? '&' : '?') + 'pd=embed&n=' + m.index;
  if (frame.dataset.url !== url) {
    frame.dataset.url = url;
    frame.src = url;
    postedStepFor = null;
  } else {
    postStep();
  }
  fit();
}

frame.addEventListener('load', () => {
  setTimeout(postStep, 60);
  fit();
});

window.addEventListener('resize', fit);

// the slide is served by the same origin, so a forwarded click can be applied directly
pd.onClick((p) => {
  if (!frame || !p) return;
  try {
    const doc = frame.contentDocument;
    const el = doc && doc.elementFromPoint(p.x * frame.contentWindow.innerWidth, p.y * frame.contentWindow.innerHeight);
    if (el && el !== doc.documentElement && el !== doc.body) {
      window.__pdForward = true;      // a forwarded click must not翻页
      try { el.click(); } finally { setTimeout(() => { window.__pdForward = false; }, 0); }
      return;
    }
    // blank area: a forwarded click must never advance the page (翻页由演讲者端决定)
  } catch (e) {
    try { frame.contentWindow.postMessage({ type: 'pd:click', x: p.x, y: p.y }, '*'); } catch (err) { }
  }
});

function setRangeAt(doc, win, x, y) {
  try {
    const el = doc && doc.elementFromPoint(x * win.innerWidth, y * win.innerHeight);
    if (!el || el.tagName !== 'INPUT' || el.type !== 'range') return false;
    const absX = x * win.innerWidth;
    const r = el.getBoundingClientRect();
    const min = Number(el.min || 0), max = Number(el.max || 100);
    let v = min + ((absX - r.left) / Math.max(1, r.width)) * (max - min);
    v = Math.max(min, Math.min(max, v));
    const step = Number(el.step || 1);
    if (step > 0) v = Math.round(v / step) * step;
    const sv = String(v);
    if (el.value === sv) return true;
    el.value = sv;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  } catch (e) { return false; }
}

function poke(el, type, win, x, y, buttons) {
  try {
    if (!el || !win) return;
    el.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, composed: true,
      clientX: x * win.innerWidth, clientY: y * win.innerHeight,
      pointerId: 1, pointerType: 'mouse', isPrimary: true,
      buttons: buttons, pressure: buttons ? 0.5 : 0,
    }));
  } catch (e) { }
}

pd.onDrag((p) => {
  if (!frame || !p) return;
  try {
    const doc = frame.contentDocument;
    const win = frame.contentWindow;
    const el = doc && doc.elementFromPoint(p.x * win.innerWidth, p.y * win.innerHeight);
    if (el && el.tagName === 'INPUT' && el.type === 'range') { setRangeAt(doc, win, p.x, p.y); return; }
    if (p.phase === 'start') poke(el, 'pointerdown', win, p.x, p.y, 1);
    else if (p.phase === 'move') poke(el, 'pointermove', win, p.x, p.y, 1);
    else if (p.phase === 'end') poke(el, 'pointerup', win, p.x, p.y, 0);
  } catch (e) {
    try { frame.contentWindow.postMessage({ type: 'pd:drag', x: p.x, y: p.y, phase: p.phase }, '*'); } catch (err) { }
  }
});

window.addEventListener('message', (e) => {
  const d = e.data;
  if (!d || typeof d !== 'object') return;
  if (d.type === 'pd:nav' && Number.isFinite(d.index)) pd.htmlGoto(d.index);
  else if (d.type === 'pd:next') pd.htmlNext();
  else if (d.type === 'pd:prev') pd.htmlPrev();
  else if (d.type === 'pd:ready') postStep();
});

// A clicker click on the audience screen behaves like PPT: advance one step.
document.addEventListener('click', (e) => {
  if (window.__pdForward) return;           // click coming from the presenter preview
  if (!msg) return;
  if (msg.slide && msg.slide.interactive) return; // let interactive pages keep their clicks
  pd.htmlNext();
});

document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.altKey || e.metaKey) return;
  const k = e.key;
  const lower = String(k || '').toLowerCase();
  if (k === 'ArrowRight' || k === 'ArrowDown' || k === ' ' || k === 'PageDown' || k === 'Enter' || lower === 'n') { e.preventDefault(); pd.htmlNext(); }
  else if (k === 'ArrowLeft' || k === 'ArrowUp' || k === 'PageUp' || k === 'Backspace' || lower === 'p') { e.preventDefault(); pd.htmlPrev(); }
  else if (lower === 'b') { e.preventDefault(); pd.overlay('black'); }
  else if (lower === 'w') { e.preventDefault(); pd.overlay('white'); }
  else if (k === 'Escape') { e.preventDefault(); pd.stop(); }
});

pd.onSlide(show);
pd.audienceReady();
