'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../src/renderer/shared/transitions');

function fakeEl(calls) {
  return {
    animate(frames, timing) {
      const record = { frames, timing, cancelled: false, finished: Promise.resolve() };
      calls.push(record);
      return {
        finished: record.finished,
        cancel() { record.cancelled = true; },
      };
    },
  };
}

test('normalize: defaults, strings, aliases, clamping and easing validation', () => {
  assert.deepEqual(T.normalize(undefined), { type: 'none', duration: 0.5, easing: 'ease-out' });
  assert.deepEqual(T.normalize('fade'), { type: 'fade', duration: 0.5, easing: 'ease-out' });
  assert.deepEqual(T.normalize('blur', { type: 'zoom', duration: 0.8, easing: 'linear' }), { type: 'blur', duration: 0.8, easing: 'linear' });
  assert.deepEqual(T.normalize({ type: ' COVER ', duration: 0.05, easing: 'cubic-bezier(.4, 0, .2, 1)' }), { type: 'cover', duration: 0.1, easing: 'cubic-bezier(.4, 0, .2, 1)' });
  assert.equal(T.normalize({ type: 'fade', duration: 99 }).duration, 5);
  assert.equal(T.normalize({ type: 'nope' }).type, 'none');
  // arbitrary CSS injection is never accepted as an easing
  assert.equal(T.normalize({ type: 'fade', easing: 'linear; background:url(x)' }).easing, 'ease-out');
  assert.equal(T.validEasing('cubic-bezier(1.2,-0.5,.3,2)'), true);
  assert.equal(T.validEasing('steps(4)'), false);
});

test('validate reports unsupported types, durations and easings; accepts every supported type', () => {
  for (const type of T.TYPES) assert.deepEqual(T.validate({ type, duration: 0.6, easing: 'cubic-bezier(.16,1,.3,1)' }, 'x'), [], 'type ' + type);
  assert.equal(T.validate('spin', 'slide.transition').length, 1);
  assert.match(T.validate({ type: 'fade', duration: 9 }, 't')[0], /duration/);
  assert.match(T.validate({ type: 'fade', easing: 'bounce' }, 't')[0], /easing/);
  assert.deepEqual(T.validate(undefined, 't'), []);
});

test('keyframes: new presets cover and blur plus mirrored direction', () => {
  const cover = T.keyframes('cover', false);
  assert.equal(cover.incoming[0].transform, 'translateX(100%)');
  assert.equal(cover.outgoing, null);
  assert.equal(T.keyframes('cover', true).incoming[0].transform, 'translateX(-100%)');
  const blur = T.keyframes('blur', false);
  assert.match(blur.incoming[0].filter, /blur\(/);
  assert.equal(blur.incoming[1].opacity, 1);
  assert.match(blur.outgoing[1].filter, /blur\(/);
  // backing up reverses directional pushes
  assert.equal(T.keyframes('slide-left', true).incoming[0].transform, 'translateX(-100%)');
  assert.equal(T.keyframes('zoom', false).incoming[0].transform, 'scale(1.12)');
  assert.equal(T.keyframes('none', false), null);
});

test('play animates both layers with the requested timing and resolves through done', async () => {
  for (const type of ['fade', 'slide-left', 'slide-right', 'slide-up', 'slide-down', 'cover', 'zoom', 'flip', 'blur']) {
    const calls = [];
    const incoming = fakeEl(calls), outgoing = fakeEl(calls);
    const ctl = T.play({ incoming, outgoing, type, duration: 0.42, easing: 'ease-out', reverse: false });
    assert.equal(typeof ctl.done.then, 'function');
    await ctl.done;
    const frames = T.keyframes(type, false);
    assert.equal(calls.length, frames.outgoing ? 2 : 1, type + ' layer animations');
    assert.equal(calls[0].timing.duration, 420);
    assert.equal(calls[0].timing.easing, 'ease-out');
    assert.equal(calls[0].timing.fill, 'both');
    assert.deepEqual(calls[0].frames, frames.incoming);
  }
});

test('play: none/short duration is instant; cancel resolves and cancels running animations', async () => {
  const calls = [];
  assert.equal(await T.play({ incoming: fakeEl(calls), outgoing: null, type: 'none', duration: 1 }).done, undefined);
  assert.equal(calls.length, 0);
  assert.equal(await T.play({ incoming: fakeEl(calls), outgoing: null, type: 'fade', duration: 0.001 }).done, undefined);
  assert.equal(calls.length, 0);
  // controllable animations that never finish on their own
  const made = [];
  const el = { animate(frames, timing) { let r; const p = new Promise((res) => { r = res; }); const a = { frames, timing, finished: p, cancel() { a.cancelled = true; r({}); } }; made.push(a); return a; } };
  const ctl = T.play({ incoming: el, outgoing: null, type: 'fade', duration: 5 });
  ctl.cancel();
  await ctl.done;
  assert.equal(made[0].cancelled, true);
  // no Web Animations API → instant fallback
  assert.equal(await T.play({ incoming: {}, outgoing: null, type: 'fade', duration: 1 }).done, undefined);
});
