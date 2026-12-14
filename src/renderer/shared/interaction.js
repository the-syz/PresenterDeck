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
