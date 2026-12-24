/* PresenterDeck slide transitions — shared by the main process (config) and renderers (playback).
 *
 * A transition belongs to the slide being entered:
 *   deck.json  "transition": "fade"                         (deck-wide default)
 *              "transition": { "type": "slide-left", "duration": 0.6, "easing": "ease-out" }
 *   slides[i]  "transition": "none" | { ... }               (overrides the default for this slide)
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.PDTransitions = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const TYPES = ['none', 'fade', 'slide-left', 'slide-right', 'slide-up', 'slide-down', 'cover', 'zoom', 'flip', 'blur'];
  const EASINGS = ['ease', 'ease-out', 'ease-in', 'ease-in-out', 'linear'];
  // Named easings plus explicit cubic-bezier(...) curves (validated, never arbitrary CSS).
  const EASING_RE = /^(ease|ease-out|ease-in|ease-in-out|linear|cubic-bezier\(\s*-?\d*\.?\d+\s*,\s*-?\d*\.?\d+\s*,\s*-?\d*\.?\d+\s*,\s*-?\d*\.?\d+\s*\))$/;
  function validEasing(v) {
    return typeof v === 'string' && EASING_RE.test(v.trim());
  }
  const BASE = { type: 'none', duration: 0.5, easing: 'ease-out' };
  const LABELS = {
    none: '无（硬切）',
    fade: '淡入淡出',
    'slide-left': '向左推入（新页从右侧进入）',
    'slide-right': '向右推入（新页从左侧进入）',
    'slide-up': '向上推入（新页从下方进入）',
    'slide-down': '向下推入（新页从上方进入）',
    zoom: '缩放淡入',
    flip: '3D 翻页',
    cover: '覆盖滑入',
    blur: '模糊溶解',
  };

  /**
   * Normalize a deck.json transition value.
   * value === undefined/null → inherit `fallback` (or no transition).
   * Unknown type names become "none" (check-deck reports them separately).
   */
  function normalize(value, fallback) {
    const base = fallback || BASE;
    if (value === undefined || value === null) return { ...base };
    let raw = value;
    if (typeof raw === 'string') raw = { type: raw };
    if (typeof raw !== 'object' || Array.isArray(raw)) return { ...base };
    let type;
    if (raw.type === undefined || raw.type === null) type = base.type;
    else if (typeof raw.type === 'string' && TYPES.includes(raw.type.trim().toLowerCase())) type = raw.type.trim().toLowerCase();
    else type = 'none';
    let duration = raw.duration === undefined || raw.duration === null ? base.duration : Number(raw.duration);
    if (!Number.isFinite(duration)) duration = base.duration;
    duration = Math.max(0.05, Math.min(5, duration));
    if (duration < 0.1) duration = 0.1;
    const easing = validEasing(raw.easing) ? raw.easing.trim().replace(/\s+/g, ' ') : base.easing;
    return { type, duration: Math.round(duration * 1000) / 1000, easing };
  }

  /** Mirror directional presets when navigating backwards. */
  function mirror(type) {
    return {
      'slide-left': 'slide-right',
      'slide-right': 'slide-left',
      'slide-up': 'slide-down',
      'slide-down': 'slide-up',
    }[type] || type;
  }

  /** Return validation problems for check-deck (human readable, empty when valid). */
  function validate(value, where) {
    const out = [];
    if (value === undefined) return out;
    let raw = value;
    if (typeof raw === 'string') raw = { type: raw };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      out.push(where + ' 应为效果名字符串，或 { type, duration, easing } 对象');
      return out;
    }
    if (!TYPES.includes(raw.type)) out.push(where + '.type 不支持：' + String(raw.type) + '（可用：' + TYPES.join(' / ') + '）');
    if (raw.duration !== undefined && (!Number.isFinite(Number(raw.duration)) || Number(raw.duration) < 0.1 || Number(raw.duration) > 3)) {
      out.push(where + '.duration 应为 0.1–3 秒的数字');
    }
    if (raw.easing !== undefined && !validEasing(raw.easing)) out.push(where + '.easing 可用：' + EASINGS.join(' / ') + ' 或 cubic-bezier(x1,y1,x2,y2)');
    return out;
  }

  /** Keyframes for the incoming/outgoing layers. `reverse` mirrors directional presets. */
  function keyframes(type, reverse) {
    const t = reverse ? mirror(type) : type;
    switch (t) {
      case 'fade':
        return { incoming: [{ opacity: 0 }, { opacity: 1 }], outgoing: null };
      case 'blur':
        return {
          incoming: [{ opacity: 0, filter: 'blur(16px)' }, { opacity: 1, filter: 'blur(0px)' }],
          outgoing: [{ opacity: 1, filter: 'blur(0px)' }, { opacity: 0, filter: 'blur(10px)' }],
        };
      case 'cover':
        return { incoming: [{ transform: reverse ? 'translateX(-100%)' : 'translateX(100%)' }, { transform: 'translateX(0)' }], outgoing: null };
      case 'slide-left':
        return { incoming: [{ transform: 'translateX(100%)' }, { transform: 'translateX(0)' }], outgoing: [{ transform: 'translateX(0)' }, { transform: 'translateX(-100%)' }] };
      case 'slide-right':
        return { incoming: [{ transform: 'translateX(-100%)' }, { transform: 'translateX(0)' }], outgoing: [{ transform: 'translateX(0)' }, { transform: 'translateX(100%)' }] };
      case 'slide-up':
        return { incoming: [{ transform: 'translateY(100%)' }, { transform: 'translateY(0)' }], outgoing: [{ transform: 'translateY(0)' }, { transform: 'translateY(-100%)' }] };
      case 'slide-down':
        return { incoming: [{ transform: 'translateY(-100%)' }, { transform: 'translateY(0)' }], outgoing: [{ transform: 'translateY(0)' }, { transform: 'translateY(100%)' }] };
      case 'zoom':
        return { incoming: [{ opacity: 0, transform: 'scale(1.12)' }, { opacity: 1, transform: 'scale(1)' }], outgoing: null };
      case 'flip': {
        const sign = reverse ? -1 : 1;
        return {
          incoming: [{ transform: `perspective(1600px) rotateY(${90 * sign}deg)`, opacity: 0.35 }, { transform: 'perspective(1600px) rotateY(0deg)', opacity: 1 }],
          outgoing: [{ transform: 'perspective(1600px) rotateY(0deg)', opacity: 1 }, { transform: `perspective(1600px) rotateY(${-90 * sign}deg)`, opacity: 0.35 }],
        };
      }
      default:
        return null;
    }
  }

  /**
   * Animate `incoming` over `outgoing` (both absolutely positioned layers).
   * Works with the Web Animations API; when it is unavailable the returned
   * controller resolves immediately so callers just swap.
   * Returns { done: Promise, cancel() }.
   */
  function play({ incoming, outgoing, type, duration, easing, reverse }) {
    const frames = keyframes(type, reverse);
    const ms = Math.max(0, Math.round(Number(duration) * 1000));
    let finish;
    const done = new Promise((resolve) => { finish = resolve; });
    if (!frames || ms < 20 || !incoming || typeof incoming.animate !== 'function') return { done: Promise.resolve(), cancel() { } };
    const timing = { duration: ms, easing: easing || 'ease-out', fill: 'both' };
    const aIn = incoming.animate(frames.incoming, timing);
    let aOut = null;
    if (frames.outgoing && outgoing && typeof outgoing.animate === 'function') {
      aOut = outgoing.animate(frames.outgoing, { ...timing, easing: easing || 'ease-in-out' });
    }
    const safety = setTimeout(() => finish(), ms + 250);
    Promise.allSettled([aIn.finished, aOut ? aOut.finished : Promise.resolve()]).then(() => {
      clearTimeout(safety);
      finish();
    });
    let cancelled = false;
    return {
      done,
      cancel() {
        if (cancelled) return;
        cancelled = true;
        clearTimeout(safety);
        try { aIn.cancel(); } catch { }
        try { if (aOut) aOut.cancel(); } catch { }
        finish();
      },
    };
  }

  return { TYPES, EASINGS, BASE, LABELS, validEasing, normalize, mirror, validate, keyframes, play };
});
