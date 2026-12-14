'use strict';
const stage = document.getElementById('stage');
const frame = document.getElementById('slideFrame');
const idle = document.getElementById('idle');
const endCard = document.getElementById('endCard');

let msg = null;
let deckSize = { width: 1280, height: 720 };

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

function forward(type, payload) {
  try { PDInteraction.apply(frame.contentDocument, frame.contentWindow, { ...payload, type }); }
  catch { if (frame.contentWindow) frame.contentWindow.postMessage({ ...payload, type }, '*'); }
}
pd.onClick(payload => forward('pd:click', payload));
pd.onDrag(payload => forward('pd:drag', payload));

window.addEventListener('message', (e) => {
  if (e.source !== frame.contentWindow) return;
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

pd.onSlide(show);
pd.audienceReady();
