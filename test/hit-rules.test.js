'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('../src/renderer/shared/hit-rules');

function node(map, opts) {
  const o = opts || {};
  const el = {
    nodeType: 1,
    tagName: o.tag || '',
    _map: map || {},
    _cursor: o.cursor || 'auto',
    hasAttribute: (n) => !!(o.attrs && o.attrs[n]),
    closest(sel) {
      for (const part of String(sel).split(',')) {
        const p = part.trim();
        if (this._map[p]) return this._map[p] === true ? this : this._map[p];
      }
      return null;
    },
  };
  return el;
}
function env(el, opts) {
  const o = opts || {};
  const doc = { documentElement: { dataset: o.optOut ? { pdInteractive: 'true' } : {} } };
  const win = {
    getComputedStyle: (n) => ({ cursor: (n && n._cursor) || 'auto' }),
    getSelection: () => o.selection || '',
  };
  return { doc, win, el };
}
function click(el, extra, opts) {
  const { doc, win } = env(el, opts);
  const evt = Object.assign({ isTrusted: true, defaultPrevented: false, button: 0, target: el }, extra || {});
  return H.clickShouldAdvance(doc, win, evt, !!(opts && opts.slideInteractive));
}

test('blank space, plain text and decorative shapes advance the show', () => {
  const blank = node({});
  assert.equal(click(blank), true);
  const text = node({});
  assert.equal(click(text, {}, { slideInteractive: false }), true);
  // decorative svg/canvas on a non-interactive slide is illustration, not a widget
  const illustration = node({ svg: true });
  assert.equal(H.isInteractiveTarget(env(illustration).doc, env(illustration).win, illustration, false), false);
  assert.equal(click(illustration, {}, { slideInteractive: false }), true);
  // click landing on a text node (target has no nodeType 1) counts as blank
  assert.equal(click(null), true);
});

test('form controls, links, ARIA widgets and marked regions belong to the page', () => {
  for (const sel of ['a', 'button', 'input', 'select', 'textarea', 'label', 'summary', '[contenteditable="true"]', '[role="button"]', '[role="slider"]', '[role="tab"]', '[role="checkbox"]', '[role="switch"]', '[role="link"]', '[role="menuitem"]', '[role="option"]', '[data-action]', '[data-pd-click]', '[data-pd-no-advance]', '[data-pd-interactive]']) {
    const el = node({ [sel]: true });
    const e = env(el);
    assert.equal(H.isInteractiveTarget(e.doc, e.win, el, false), true, sel);
    assert.equal(click(el), false, sel);
  }
  // a span inside a button: closest() walks up and finds it
  const button = node({ button: true });
  const span = node({ button });
  assert.equal(click(span), false);
});

test('interactive slides: only widgets claim the click — decorative snow canvas is still blank space', () => {
  // A full-page decoration canvas (snow) with a default cursor must not swallow clicks on an interactive slide.
  const snow = node({ canvas: true });
  assert.equal(click(snow, {}, { slideInteractive: true }), true);
  // A real 3D / drawing canvas is marked interactive or styled with a grab/pointer cursor (three.js #model: cursor:grab).
  const model = node({ canvas: true }, { tag: 'CANVAS', cursor: 'grab' });
  assert.equal(click(model, {}, { slideInteractive: false }), false);
  const svg = node({ svg: true }, { tag: 'svg', cursor: 'pointer' });
  assert.equal(click(svg, {}, { slideInteractive: true }), false);
  const draggable = node({ '[draggable="true"]': true });
  assert.equal(click(draggable, {}, { slideInteractive: false }), false);
  const video = node({ video: true }, { tag: 'VIDEO', attrs: { controls: true } });
  assert.equal(click(video, {}, { slideInteractive: false }), false);
  const silentVideo = node({ video: true }, { tag: 'VIDEO' });
  assert.equal(click(silentVideo, {}, { slideInteractive: true }), true);
  // marked surface stays interactive everywhere
  const marked = node({ canvas: true }, { tag: 'CANVAS', attrs: { 'data-pd-interactive': true } });
  assert.equal(click(marked, {}, { slideInteractive: false }), false);
  // a pointer/grab cursor makes any element feel clickable
  assert.equal(click(node({}, { cursor: 'pointer' })), false);
  assert.equal(click(node({ svg: true }, { cursor: 'grab' }), {}, { slideInteractive: false }), false);
  assert.equal(click(node({ div: true }, { cursor: 'default' })), true);
});

test('synthetic clicks, prevented events, non-primary buttons, selections and legacy opt-out never advance', () => {
  const blank = node({});
  assert.equal(click(blank, { isTrusted: false }), false);
  assert.equal(click(blank, { defaultPrevented: true }), false);
  assert.equal(click(blank, { button: 2 }), false);
  assert.equal(click(blank, {}, { selection: 'selected text' }), false);
  assert.equal(click(blank, {}, { optOut: true }), false);
  const e = env(null, { optOut: true });
  assert.equal(H.pageOptedOut(e.doc), true);
  assert.equal(H.clickShouldAdvance(e.doc, e.win, null, false), false);
  // mouse-event button missing (keyboard/programmatic) still allowed if trusted
  assert.equal(click(blank, { button: undefined }), true);
});
