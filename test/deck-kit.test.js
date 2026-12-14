'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('public deck kit remains standalone and forwards click, range, drag and step messages', () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/renderer/shared/deck-kit.js'), 'utf8');
  const windowListeners = new Map();
  const documentListeners = new Map();
  const parentMessages = [];
  const dispatched = [];
  let clickCount = 0;
  const button = { tagName: 'BUTTON', click() { clickCount++; }, dispatchEvent(event) { dispatched.push(event.type); } };
  const range = {
    tagName: 'INPUT', type: 'range', min: '2', max: '10', step: '2', value: '2',
    getBoundingClientRect: () => ({ left: 0, width: 100 }),
    dispatchEvent(event) { dispatched.push(event.type); },
  };
  let hitTarget = button;
  const parent = { postMessage: (message) => parentMessages.push(message) };
  const window = {
    parent, innerWidth: 100, innerHeight: 100, listeners: windowListeners,
    addEventListener(type, handler) { windowListeners.set(type, handler); },
    getSelection: () => '',
    Event: function Event(type) { this.type = type; },
    PointerEvent: function PointerEvent(type, init) { this.type = type; Object.assign(this, init); },
  };
  window.window = window;
  const document = {
    head: { appendChild() {} },
    documentElement: { dataset: {} },
    body: {},
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: () => ({ style: {} }),
    addEventListener(type, handler) { documentListeners.set(type, handler); },
    elementFromPoint: () => hitTarget,
  };

  vm.runInNewContext(source, { window, document, console });
  assert.equal(typeof window.Deck.next, 'function');
  assert.equal(typeof window.PDInteraction.apply, 'function', 'deck-kit exposes its embedded interaction helper');

  window.Deck.next();
  assert.equal(parentMessages.at(-1).type, 'pd:next');

  windowListeners.get('message')({ source: parent, data: { type: 'pd:click', x: 0.5, y: 0.5 } });
  assert.equal(clickCount, 1);

  hitTarget = range;
  windowListeners.get('message')({ source: parent, data: { type: 'pd:drag', x: 0.8, y: 0.5, phase: 'move' } });
  assert.equal(range.value, '8');
  assert.deepEqual(dispatched, ['input', 'change']);

  hitTarget = button;
  windowListeners.get('message')({ source: parent, data: { type: 'pd:drag', x: 0.5, y: 0.5, phase: 'start' } });
  assert.equal(dispatched.at(-1), 'pointerdown');

  windowListeners.get('message')({ source: parent, data: { type: 'pd:step', step: 2, total: 3 } });
  assert.equal(window.Deck.step, 2);
  assert.equal(window.Deck.steps, 3);
  windowListeners.get('message')({ source: {}, data: { type: 'pd:step', step: 0, total: 0 } });
  assert.equal(window.Deck.step, 2, 'messages from unrelated frames are ignored');

  hitTarget = document.body;
  window.__pdForwardClickAdvances = true;
  const before = parentMessages.length;
  windowListeners.get('message')({ source: parent, data: { type: 'pd:click', x: 0.5, y: 0.5 } });
  assert.equal(parentMessages.length, before + 1);
  assert.equal(parentMessages.at(-1).type, 'pd:next');
});
