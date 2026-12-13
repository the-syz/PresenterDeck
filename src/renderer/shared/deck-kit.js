/* PresenterDeck slide kit — include with <script src="/__pdeck/shared/deck-kit.js"></script>
 *
 * A slide page does not need to do anything to be paginated. The player drives
 * it through postMessage. Optional helpers:
 *   Deck.steps      number of in-page steps (or <meta name="deck-steps" content="3">)
 *   Deck.onStep(fn) fn(step) is called whenever the step changes
 *   Deck.next()/prev()/go(index) ask the player to navigate (for buttons/links)
 *   Deck.isEmbedded true when running inside the player (vs opened directly)
 * Default behaviour: elements with data-step="k" appear when step >= k.
 */
(function () {
  'use strict';
  const meta = document.querySelector('meta[name="deck-steps"]');
  const api = {
    steps: meta ? parseInt(meta.getAttribute('content'), 10) || 0 : 0,
    step: 0,
    isEmbedded: window.parent !== window,
    listeners: [],
  };

  if (api.isEmbedded) {
    const css = document.createElement('style');
    css.textContent = '[data-step]:not([data-keep]){opacity:0;transition:opacity .25s ease} [data-step].pd-on{opacity:1}';
    document.head.appendChild(css);
  }

  function apply(step) {
    api.step = step;
    document.querySelectorAll('[data-step]').forEach((el) => {
      const k = parseInt(el.getAttribute('data-step'), 10) || 1;
      el.classList.toggle('pd-on', step >= k);
    });
    for (const fn of api.listeners) { try { fn(step, api.steps); } catch (e) { console.error(e); } }
  }

  api.onStep = (fn) => { api.listeners.push(fn); return () => { api.listeners = api.listeners.filter((f) => f !== fn); }; };
  api.next = () => window.parent.postMessage({ type: 'pd:next' }, '*');
  api.prev = () => window.parent.postMessage({ type: 'pd:prev' }, '*');
  api.go = (index) => window.parent.postMessage({ type: 'pd:nav', index }, '*');

  // clicking the slide itself advances one step, like a clicker (unless the page opted out)
  if (api.isEmbedded) {
    document.addEventListener('click', (e) => {
      // synthetic clicks (forwarded from the presenter, or mirrored by it) must not advance:
      // 翻页只由演讲者端决定，避免交互模式下点空白也翻页
      if (e.isTrusted === false) return;
      const t = e.target;
      if (t && t.closest && t.closest('a,button,input,select,textarea,label,[data-action],[data-pd-no-advance]')) return;
      const root = document.documentElement;
      if (root && root.dataset && root.dataset.pdInteractive === 'true') return;
      if (window.getSelection && String(window.getSelection())) return;
      window.parent.postMessage({ type: 'pd:next' }, '*');
    }, false);
  }

  window.addEventListener('message', (e) => {
    const d = e.data;
    if (!d || typeof d !== 'object') return;
    if (d.type === 'pd:click') {
      const x = Math.round((d.x || 0) * window.innerWidth);
      const y = Math.round((d.y || 0) * window.innerHeight);
      const el = document.elementFromPoint(x, y);
      if (el && el !== document.documentElement && el !== document.body) {
        try { el.click(); } catch (e) { }
      } else if (window.__pdForwardClickAdvances) {
        api.next();
      }
      return;
    }
    if (d.type === 'pd:drag') {
      const cx = (d.x || 0) * window.innerWidth;
      const cy = (d.y || 0) * window.innerHeight;
      const el = document.elementFromPoint(cx, cy);
      if (el && el.tagName === 'INPUT' && el.type === 'range') {
        const r = el.getBoundingClientRect();
        const min = Number(el.min || 0), max = Number(el.max || 100);
        let v = min + ((cx - r.left) / Math.max(1, r.width)) * (max - min);
        v = Math.max(min, Math.min(max, v));
        const step = Number(el.step || 1);
        if (step > 0) v = Math.round(v / step) * step;
        const sv = String(v);
        if (el.value !== sv) {
          el.value = sv;
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        }
      } else if (el) {
        const type = d.phase === 'start' ? 'pointerdown' : (d.phase === 'end' ? 'pointerup' : 'pointermove');
        try {
          el.dispatchEvent(new PointerEvent(type, {
            bubbles: true, cancelable: true, composed: true,
            clientX: cx, clientY: cy, pointerId: 1, pointerType: 'mouse',
            isPrimary: true, buttons: type === 'pointerup' ? 0 : 1,
            pressure: type === 'pointerup' ? 0 : 0.5,
          }));
        } catch (e) { }
      }
      return;
    }
    if (d.type === 'pd:step') {
      if (typeof d.total === 'number' && d.total > 0) api.steps = d.total;
      apply(d.step || 0);
    }
  });

  window.Deck = api;
  apply(0);
  if (api.isEmbedded) window.parent.postMessage({ type: 'pd:ready' }, '*');
})();
