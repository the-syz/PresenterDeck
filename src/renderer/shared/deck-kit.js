/* Shared pointer operations for presenter, audience and deck pages. */
(function (root) {
  'use strict';
  function hit(doc, win, x, y) { return doc.elementFromPoint(x * win.innerWidth, y * win.innerHeight); }
  function setRange(el, win, x) {
    if (!el || el.tagName !== 'INPUT' || el.type !== 'range') return false;
    const bounds = el.getBoundingClientRect();
    const min = Number(el.min || 0), max = Number(el.max || 100), step = Number(el.step || 1);
    let value = min + (x * win.innerWidth - bounds.left) / Math.max(1, bounds.width) * (max - min);
    if (step > 0) value = min + Math.round((value - min) / step) * step;
    value = Math.max(min, Math.min(max, value));
    if (el.value !== String(value)) {
      el.value = String(value);
      el.dispatchEvent(new win.Event('input', { bubbles: true }));
      el.dispatchEvent(new win.Event('change', { bubbles: true }));
    }
    return true;
  }
  function pointer(el, type, win, x, y, buttons) {
    if (!el) return;
    el.dispatchEvent(new win.PointerEvent(type, { bubbles: true, cancelable: true, composed: true,
      clientX: x * win.innerWidth, clientY: y * win.innerHeight,
      pointerId: 1, pointerType: 'mouse', isPrimary: true, buttons, pressure: buttons ? 0.5 : 0 }));
  }
  function apply(doc, win, message) {
    if (!message || !Number.isFinite(message.x) || !Number.isFinite(message.y)) return;
    const { x, y } = message;
    const el = hit(doc, win, x, y);
    if (message.type === 'pd:click') {
      if (el && el !== doc.body && el !== doc.documentElement) el.click();
    } else if (message.type === 'pd:drag' && !setRange(el, win, x)) {
      const type = message.phase === 'start' ? 'pointerdown' : message.phase === 'end' ? 'pointerup' : 'pointermove';
      pointer(el, type, win, x, y, type === 'pointerup' ? 0 : 1);
    }
  }
  root.PDInteraction = { hit, setRange, pointer, apply };
})(typeof window === 'undefined' ? globalThis : window);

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
  // hit-rules.js is injected right before us by the player; pages that include only deck-kit.js
  // (older decks) pull it in synchronously while the document is still parsing.
  if (window.parent !== window && !window.PDHitRules && document.readyState === 'loading') {
    document.write('<script src="/__pdeck/shared/hit-rules.js"><\/script>');
  }
  const meta = document.querySelector('meta[name="deck-steps"]');
  const api = {
    steps: meta ? parseInt(meta.getAttribute('content'), 10) || 0 : 0,
    step: 0,
    interactive: false,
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

  // Clicking empty space (or plain text / decoration) advances one step, like a clicker.
  // Clicks on real controls / interactive surfaces belong to the page (see shared/hit-rules.js).
  if (api.isEmbedded) {
    document.addEventListener('click', (e) => {
      const rules = window.PDHitRules;
      if (rules) {
        if (!rules.clickShouldAdvance(document, window, e, api.interactive)) return;
      } else {
        // minimal fallback if hit-rules.js could not be loaded
        if (e.isTrusted === false) return;
        const t = e.target;
        if (t && t.closest && t.closest('a,button,input,select,textarea,label,summary,[contenteditable="true"],[data-action],[data-pd-click],[data-pd-no-advance],[data-pd-interactive]')) return;
        const root = document.documentElement;
        if (root && root.dataset && root.dataset.pdInteractive === 'true') return;
        if (window.getSelection && String(window.getSelection())) return;
      }
      window.parent.postMessage({ type: 'pd:next' }, '*');
    }, false);
  }

  window.addEventListener('message', (e) => {
    if (e.source !== window.parent) return;
    const d = e.data;
    if (!d || typeof d !== 'object') return;
    if (d.type === 'pd:click' && window.__pdForwardClickAdvances) {
      const el = window.PDInteraction.hit(document, window, d.x || 0, d.y || 0);
      if (!el || el === document.body || el === document.documentElement) { api.next(); return; }
    }
    if (d.type === 'pd:click' || d.type === 'pd:drag') { window.PDInteraction.apply(document, window, d); return; }
    if (d.type === 'pd:step') {
      if (typeof d.total === 'number' && d.total > 0) api.steps = d.total;
      api.interactive = !!d.interactive;
      apply(d.step || 0);
    }
  });

  window.Deck = api;
  apply(0);
  if (api.isEmbedded) window.parent.postMessage({ type: 'pd:ready' }, '*');
})();
