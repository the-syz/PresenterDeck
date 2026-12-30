'use strict';
/* Audience screen: two stacked slide layers so page changes can be animated.
 * One layer is "active" (what the audience sees); a transition loads the incoming
 * slide into the other layer, waits for its load event, then plays the WAAPI
 * transition and swaps. In-page steps never reload the iframe. */
const stage = document.getElementById('stage');
const idle = document.getElementById('idle');
const endCard = document.getElementById('endCard');
const T = window.PDTransitions;

function makeLayer(id) {
  const el = document.getElementById(id);
  return { el, box: el.querySelector('.slide-box'), frame: el.querySelector('.slide-frame'), url: '' };
}
const layers = [makeLayer('layerA'), makeLayer('layerB')];

let msg = null;
let lastIndex = null;
let active = 0;
let deckSize = { width: 1280, height: 720 };
let transition = null;   // { seq, inc, out, phase: 'loading' | 'anim', reverse, ctl }
let seqCounter = 0;

function activeLayer() { return layers[active]; }
function layerOf(frame) { return layers.find((l) => l.frame === frame) || null; }
function frameUrl(m) { return m.url + (m.url.indexOf('?') >= 0 ? '&' : '?') + 'pd=embed&n=' + m.index; }

function fit() {
  const r = stage.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const s = Math.min(r.width / deckSize.width, r.height / deckSize.height);
  const w = deckSize.width * s, h = deckSize.height * s;
  const tx = (r.width - w) / 2, ty = (r.height - h) / 2;
  for (const l of layers) {
    l.box.style.width = deckSize.width + 'px';
    l.box.style.height = deckSize.height + 'px';
    l.box.style.transform = `translate(${tx}px, ${ty}px) scale(${s})`;
  }
}

function postStepTo(layer) {
  if (!msg || !layer || !layer.frame.contentWindow) return;
  const slide = msg.slide || {};
  try {
    layer.frame.contentWindow.postMessage({
      type: 'pd:step', step: msg.step || 0, total: slide.steps || 0, index: msg.index, interactive: !!slide.interactive,
    }, '*');
  } catch (e) { }
}
function postStep() { postStepTo(activeLayer()); }

function clearLayerAnim(el) {
  el.style.transform = '';
  el.style.opacity = '';
  el.style.zIndex = '';
  try { el.getAnimations().forEach((a) => { try { a.cancel(); } catch (e) { } }); } catch (e) { }
}

/** Finish any in-flight transition immediately: incoming becomes active, outgoing is parked. */
function settleTransition() {
  if (!transition) return;
  const tr = transition;
  transition = null;
  if (tr.ctl) tr.ctl.cancel();
  const inc = tr.inc, out = tr.out;
  clearLayerAnim(inc.el);
  clearLayerAnim(out.el);
  out.el.classList.remove('on');
  out.el.hidden = true;
  out.url = '';
  try { out.frame.src = 'about:blank'; } catch (e) { }
  inc.el.classList.add('on');
  inc.el.hidden = false;
  active = layers.indexOf(inc);
  postStep();
}

function parkLayers(keep) {
  for (const l of layers) {
    if (l === keep) continue;
    clearLayerAnim(l.el);
    l.el.classList.remove('on');
    l.el.hidden = true;
  }
}

/** Load one slide directly into the active layer (first slide, hard cut, hot reload, back from end). */
function showInstantly(m, url) {
  const lay = activeLayer();
  for (const l of layers) {
    if (l === lay) continue;
    clearLayerAnim(l.el);
    l.el.classList.remove('on');
    l.el.hidden = true;
  }
  clearLayerAnim(lay.el);
  lay.el.hidden = false;
  lay.el.classList.add('on');
  lay.el.style.zIndex = '';
  if (lay.url !== url) {
    lay.url = url;
    lay.frame.src = url;
  } else if (lay.frame.dataset.loaded === '1') {
    postStepTo(lay);
  }
}

function startTransition(m, url, cfg, reverse) {
  const out = activeLayer();
  const inc = layers[1 - layers.indexOf(out)];
  const seq = ++seqCounter;
  transition = { seq, inc, out, phase: 'loading', reverse, cfg, ctl: null };
  // preload the incoming slide underneath (invisible) while the old one stays on screen
  clearLayerAnim(inc.el);
  inc.el.hidden = false;
  inc.el.style.visibility = 'hidden';
  inc.el.style.zIndex = '2';
  out.el.style.zIndex = '1';
  inc.url = url;
  inc.frame.dataset.loaded = '';
  inc.frame.src = url;
}

function beginAnimation(tr) {
  if (!transition || transition.seq !== tr.seq) return;
  tr.phase = 'anim';
  const inc = tr.inc, out = tr.out;
  inc.el.style.visibility = '';
  tr.inc.el.classList.add('on');
  // make sure the freshly loaded page is already on its requested in-page step
  postStepTo(inc);
  const cfg = tr.cfg;
  if (!T || !cfg || cfg.type === 'none') { settleTransition(); return; }
  tr.ctl = T.play({ incoming: inc.el, outgoing: out.el, type: cfg.type, duration: cfg.duration, easing: cfg.easing, reverse: tr.reverse });
  const myTr = tr;
  tr.ctl.done.then(() => {
    if (transition !== myTr) return;
    transition = null;
    clearLayerAnim(inc.el);
    clearLayerAnim(out.el);
    out.el.classList.remove('on');
    out.el.hidden = true;
    out.url = '';
    try { out.frame.src = 'about:blank'; } catch (e) { }
    inc.el.classList.add('on');
    active = layers.indexOf(inc);
    postStep();
    fit();
  });
}

function onLayerLoad(layer) {
  layer.frame.dataset.loaded = '1';
  const tr = transition;
  if (tr && tr.inc === layer && tr.phase === 'loading') {
    layer.frame.dataset.loaded = '1';
    beginAnimation(tr);
    return;
  }
  if (layer === activeLayer()) {
    fit();
    postStepTo(layer);
  }
}
for (const l of layers) if (l.frame) l.frame.addEventListener('load', () => onLayerLoad(l));

function show(m) {
  msg = m;
  deckSize = { width: m.width || 1280, height: m.height || 720 };
  if (m.ended) {
    // finish/park any motion, then cover everything with the black end card
    if (transition) settleTransition();
    endCard.classList.add('on');
    idle.hidden = true;
    parkLayers(null);
    return;
  }
  endCard.classList.remove('on');
  if (!m.url) return;
  idle.hidden = true;
  const url = frameUrl(m);
  const slide = m.slide || {};
  const sameIndex = lastIndex === m.index;
  const activeNow = activeLayer();

  if (transition) {
    const tr = transition;
    if (sameIndex && tr.inc.url === url) {
      // e.g. only the step changed while the incoming slide is still loading/animating
      if (tr.phase === 'anim') postStepTo(tr.inc);
      return;
    }
    // a new navigation arrived mid-flight: promote the in-flight slide, then continue from there
    settleTransition();
  }

  if (sameIndex && activeNow.url === url) {
    // step change on the same page, or returning from the end card
    activeNow.el.hidden = false;
    activeNow.el.classList.add('on');
    postStep();
    fit();
    return;
  }
  if (sameIndex && activeNow.url !== url) {
    // same page but a new URL: hot reload (the file changed on disk). Swap without a transition.
    showInstantly(m, url);
    fit();
    return;
  }
  // a different slide
  const forward = lastIndex == null ? true : m.index > lastIndex;
  lastIndex = m.index;
  const cfg = T ? T.normalize(m.transition || slide.transition) : { type: 'none' };
  if (cfg.type === 'none') {
    activeNow.url = '';
    showInstantly(m, url);
  } else {
    startTransition(m, url, cfg, !forward);
    // lastIndex already updated; the incoming layer becomes active when the animation finishes
  }
  fit();
}

window.addEventListener('resize', fit);

function forward(type, payload) {
  const lay = activeLayer();
  try { PDInteraction.apply(lay.frame.contentDocument, lay.frame.contentWindow, { ...payload, type }); }
  catch { if (lay.frame.contentWindow) lay.frame.contentWindow.postMessage({ ...payload, type }, '*'); }
}
pd.onClick(payload => forward('pd:click', payload));
pd.onDrag(payload => forward('pd:drag', payload));

window.addEventListener('message', (e) => {
  const sender = layers.find((l) => e.source === l.frame.contentWindow);
  if (!sender) return;
  const d = e.data;
  if (!d || typeof d !== 'object') return;
  if (d.type === 'pd:ready') { postStepTo(sender); return; }
  // navigation intents only from the slide the audience is actually looking at
  const tr = transition;
  const incoming = tr && sender === tr.inc;
  if (sender !== activeLayer() && !incoming) return;
  if (d.type === 'pd:nav' && Number.isFinite(d.index)) pd.htmlGoto(d.index);
  else if (d.type === 'pd:next') pd.htmlNext();
  else if (d.type === 'pd:prev') pd.htmlPrev();
});

// A clicker click on the empty letterbox / stage outside the iframe advances one step, like PPT.
document.addEventListener('click', (e) => {
  if (window.__pdForward) return;           // click coming from the presenter preview
  if (!msg || msg.ended) return;
  if (e.target && e.target.closest && e.target.closest('#singleTools,#singleToolsHotspot,#singleNav,#singleNavHotspot,#endCard')) return;
  pd.htmlNext();
});

pd.onSlide(show);
pd.audienceReady();
