'use strict';
const assert = require('node:assert');
const { computeLayout, swappedSettings } = require('../src/main/layout.js');

const D1 = { id: 1, x: 0, y: 0, width: 1920, height: 1080, primary: true };
const D2 = { id: 2, x: 1920, y: 0, width: 1280, height: 800, primary: false };
const D3 = { id: 3, x: -1366, y: 0, width: 1366, height: 768, primary: false };

let pass = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { console.log('  FAIL ' + name + ' -> ' + e.message); process.exitCode = 1; }
}

t('no displays', () => {
  const l = computeLayout({ screens: [], monitors: {}, settings: {} });
  assert.equal(l.mode, 'none');
  assert.equal(l.audienceId, null);
});

t('single display, presenter off', () => {
  const l = computeLayout({ screens: [D1], monitors: { screenCount: 1 }, settings: { presenterOnSingleScreen: false } });
  assert.equal(l.mode, 'single');
  assert.equal(l.audienceId, 1);
  assert.equal(l.presenterId, null);
});

t('single display, presenter on (floating window)', () => {
  const l = computeLayout({ screens: [D1], monitors: { screenCount: 1 }, settings: { presenterOnSingleScreen: true } });
  assert.equal(l.audienceId, 1);
  assert.equal(l.presenterId, 1);
  assert.equal(l.singleScreen, true);
});

t('mirrored (2 physical panels, 1 screen)', () => {
  const l = computeLayout({ screens: [D1], monitors: { screenCount: 1, monitorCount: 2, mirrored: true }, settings: {} });
  assert.equal(l.mode, 'single');
  assert.equal(l.audienceId, 1);
});

t('dual, default: audience on secondary, presenter on primary', () => {
  const l = computeLayout({ screens: [D1, D2], monitors: { screenCount: 2, monitorCount: 2, mirrored: false }, settings: {} });
  assert.equal(l.mode, 'dual');
  assert.equal(l.audienceId, 2);
  assert.equal(l.presenterId, 1);
});

t('dual, saved choice respected', () => {
  const l = computeLayout({ screens: [D1, D2], monitors: {}, settings: { audienceDisplay: 1, presenterDisplay: 2 } });
  assert.equal(l.audienceId, 1);
  assert.equal(l.presenterId, 2);
});

t('dual, stale saved ids fall back', () => {
  const l = computeLayout({ screens: [D1, D2], monitors: {}, settings: { audienceDisplay: 99, presenterDisplay: 98 } });
  assert.equal(l.audienceId, 2);
  assert.equal(l.presenterId, 1);
});

t('dual, saved ids collide -> presenter falls back', () => {
  const l = computeLayout({ screens: [D1, D2], monitors: {}, settings: { audienceDisplay: 2, presenterDisplay: 2 } });
  assert.equal(l.audienceId, 2);
  assert.equal(l.presenterId, 1);
});

t('three displays: audience secondary, presenter primary', () => {
  const l = computeLayout({ screens: [D1, D2, D3], monitors: {}, settings: {} });
  assert.equal(l.mode, 'dual');
  assert.equal(l.audienceId, 2);
  assert.ok(l.presenterId === 1 || l.presenterId === 3);
  assert.notEqual(l.presenterId, l.audienceId);
});

t('swap flips settings and recomputes', () => {
  const before = computeLayout({ screens: [D1, D2], monitors: {}, settings: {} });
  const sw = swappedSettings(before, {});
  assert.deepEqual({ a: sw.audienceDisplay, p: sw.presenterDisplay }, { a: 1, p: 2 });
  const after = computeLayout({ screens: [D1, D2], monitors: {}, settings: sw });
  assert.equal(after.audienceId, 1);
  assert.equal(after.presenterId, 2);
});

t('swap on single screen is refused', () => {
  const l = computeLayout({ screens: [D1], monitors: {}, settings: {} });
  assert.equal(swappedSettings(l, {}), null);
});

t('monitor count larger than screen count => mirrored', () => {
  const l = computeLayout({ screens: [D1], monitors: { screenCount: 1, monitorCount: 2, mirrored: true }, settings: { presenterOnSingleScreen: false } });
  assert.equal(l.singleScreen, true);
  assert.equal(l.reason, 'display mirroring');
});

console.log('\n' + pass + ' layout cases passed');
