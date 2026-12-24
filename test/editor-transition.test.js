'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EditorModel } = require('../src/main/editor-model');
const { loadDeck } = require('../src/main/deck');

function fixture(t, manifest) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-editor-tr-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  fs.writeFileSync(path.join(folder, 'deck.json'), JSON.stringify(manifest || { title: '转场测试', transition: 'fade', slides: [{ src: 'one.html', custom: 'keep' }, { src: 'two.html', transition: 'slide-left' }] }));
  fs.writeFileSync(path.join(folder, 'one.html'), '<!doctype html><html><head><meta name="deck-title" content="第一页"></head><body><h1>原始</h1></body></html>');
  fs.writeFileSync(path.join(folder, 'two.html'), '<!doctype html><html><head><meta name="deck-title" content="第二页"></head><body><h1>二</h1></body></html>');
  return { folder, model: new EditorModel(folder) };
}

test('per-slide transition inherits deck default and can be edited, validated, undone and saved', (t) => {
  const { folder, model } = fixture(t);
  let st = model.state();
  assert.deepEqual(st.slides[0].transition, { type: 'fade', duration: 0.5, easing: 'ease-out' });
  assert.deepEqual(st.slides[1].transition, { type: 'slide-left', duration: 0.5, easing: 'ease-out' });
  st = model.edit(1, { kind: 'transition', type: 'blur', duration: 0.8, easing: 'cubic-bezier(.16,1,.3,1)' });
  assert.deepEqual(st.slides[0].transition, { type: 'blur', duration: 0.8, easing: 'cubic-bezier(.16,1,.3,1)' });
  assert.equal(model.dirty(), true);
  assert.throws(() => model.edit(1, { kind: 'transition', type: 'spin', duration: 0.5 }), /不支持/);
  assert.throws(() => model.edit(1, { kind: 'transition', type: 'fade', duration: 9 }), /duration/);
  assert.throws(() => model.edit(1, { kind: 'transition', type: 'fade', duration: 0.5, easing: 'linear; background:red' }), /easing/);
  assert.throws(() => model.edit(9, { kind: 'transition', type: 'fade', duration: 0.5 }), /页码无效/);
  st = model.history('undo', 1);
  assert.deepEqual(st.slides[0].transition, { type: 'fade', duration: 0.5, easing: 'ease-out' });
  st = model.history('redo', 1);
  assert.deepEqual(st.slides[0].transition, { type: 'blur', duration: 0.8, easing: 'cubic-bezier(.16,1,.3,1)' });
  // whole-deck default can also be edited by selecting a slide that inherits it
  model.edit(2, { kind: 'transition', type: 'cover', duration: 0.6 });
  assert.deepEqual(model.state().slides[1].transition, { type: 'cover', duration: 0.6, easing: 'ease-out' });
  const backup = model.save();
  assert.ok(backup);
  const json = JSON.parse(fs.readFileSync(path.join(folder, 'deck.json'), 'utf8'));
  assert.equal(json.slides[0].custom, 'keep');
  assert.deepEqual(json.slides[0].transition, { type: 'blur', duration: 0.8, easing: 'cubic-bezier(.16,1,.3,1)' });
  assert.deepEqual(json.slides[1].transition, { type: 'cover', duration: 0.6, easing: 'ease-out' });
  assert.equal(json.transition, 'fade');
  const deck = loadDeck(folder);
  assert.deepEqual(deck.slides[0].transition, { type: 'blur', duration: 0.8, easing: 'cubic-bezier(.16,1,.3,1)' });
  assert.deepEqual(deck.slides[1].transition, { type: 'cover', duration: 0.6, easing: 'ease-out' });
});

test('changedOnDisk and reloadFromDisk take external AI edits and drop the stale draft', (t) => {
  const { folder, model } = fixture(t);
  assert.deepEqual(model.changedOnDisk(), []);
  model.edit(1, { kind: 'notes', value: '我的草稿' });
  assert.equal(model.dirty(), true);
  // external AI rewrites files behind our back
  fs.writeFileSync(path.join(folder, 'one.html'), '<!doctype html><html><head><meta name="deck-title" content="AI 改写页"></head><body><h1>AI 新标题</h1></body></html>');
  fs.writeFileSync(path.join(folder, 'deck.json'), JSON.stringify({ title: 'AI 新演示', transition: 'zoom', slides: [{ src: 'one.html' }, { src: 'two.html' }] }));
  const changed = model.changedOnDisk().map((f) => f.replace(/\\/g, '/')).sort();
  assert.deepEqual(changed, ['deck.json', 'one.html']);
  model.reloadFromDisk();
  assert.equal(model.dirty(), false);
  const st = model.state(1);
  assert.equal(st.title, 'AI 新演示');
  assert.equal(st.title, model.deck.title);
  assert.equal(st.slides[0].title, 'AI 改写页');
  assert.equal(st.slides[0].notes, '');
  assert.deepEqual(st.slides[0].transition, { type: 'zoom', duration: 0.5, easing: 'ease-out' });
  assert.ok(st.nodes.some((n) => n.tag === 'h1' && n.texts[0].value === 'AI 新标题'));
  assert.deepEqual(model.changedOnDisk(), []);
  // undo history belongs to the old draft and is gone
  assert.equal(model.undoStack.length, 0);
});
