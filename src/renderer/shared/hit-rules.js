/* PresenterDeck click rules — shared by the slide kit and the presenter preview.
 *
 * A trusted click on empty space (or plain text / decorative shapes) advances the show.
 * A click only belongs to the page when it lands on something genuinely interactive:
 *   - form controls, links, buttons, ARIA widgets, anything marked [data-action] / [data-pd-click]
 *   - anything inside [data-pd-interactive] or [data-pd-no-advance]
 *   - media with native controls, anything draggable
 *   - elements whose CSS cursor says pointer / grab / move / resize / zoom
 *     (a three.js canvas or a drawing canvas declares itself this way; a decorative
 *      snow/background canvas on an `"interactive": true` slide stays "blank")
 * `<html data-pd-interactive="true">` opts the whole page out of click-to-advance (legacy escape hatch).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.PDHitRules = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const CONTROL_SELECTOR = 'a,button,input,select,textarea,label,summary,[contenteditable="true"],[role="button"],[role="slider"],[role="tab"],[role="checkbox"],[role="switch"],[role="link"],[role="menuitem"],[role="option"],[data-action],[data-pd-click],[data-pd-no-advance],[data-pd-interactive],[draggable="true"]';
  const SURFACE_SELECTOR = 'canvas,svg,video,[draggable="true"]';
  const CURSOR_RE = /^(pointer|grab|grabbing|move|resize|zoom-in|zoom-out|col-resize|row-resize|nesw-resize|nwse-resize|ew-resize|ns-resize|all-scroll|copy)$/i;

  function closest(el, selector) {
    try { return el && el.closest ? el.closest(selector) : null; } catch (e) { return null; }
  }
  function cursorOf(win, el) {
    try { return (win.getComputedStyle(el).cursor || '').trim(); } catch (e) { return ''; }
  }

  /** True when a click on `el` belongs to the page and must NOT advance the show. */
  function isInteractiveTarget(doc, win, el, slideInteractive) {
    if (!el || el.nodeType !== 1) return false;
    if (closest(el, CONTROL_SELECTOR)) return true;
    const surface = closest(el, SURFACE_SELECTOR);
    if (surface) {
      const tag = String(surface.tagName || '').toLowerCase();
      if (surface.hasAttribute && surface.hasAttribute('data-pd-interactive')) return true;
      if ((tag === 'video' || tag === 'audio') && surface.hasAttribute && surface.hasAttribute('controls')) return true;
      if (CURSOR_RE.test(cursorOf(win, surface))) return true;
    }
    if (CURSOR_RE.test(cursorOf(win, el))) return true;
    return false;
  }

  /** Legacy whole-page opt-out: <html data-pd-interactive="true"> */
  function pageOptedOut(doc) {
    const root = doc && doc.documentElement;
    return !!(root && root.dataset && root.dataset.pdInteractive === 'true');
  }

  /**
   * Decide whether a click event should advance. Returns true/false.
   * `slideInteractive` is the manifest flag of the current slide.
   */
  function clickShouldAdvance(doc, win, event, slideInteractive) {
    if (!event) return false;
    if (event.isTrusted === false) return false;
    if (event.defaultPrevented) return false;
    if (typeof event.button === 'number' && event.button !== 0) return false;
    if (pageOptedOut(doc)) return false;
    try { if (win.getSelection && String(win.getSelection())) return false; } catch (e) { }
    const el = event.target && event.target.nodeType === 1 ? event.target : null;
    if (isInteractiveTarget(doc, win, el, slideInteractive)) return false;
    return true;
  }

  return { CONTROL_SELECTOR, SURFACE_SELECTOR, CURSOR_RE, isInteractiveTarget, pageOptedOut, clickShouldAdvance };
});
