'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DeckWatcher } = require('../src/main/deck-watcher');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-watch-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'slides'), { recursive: true });
  fs.mkdirSync(path.join(root, 'assets'), { recursive: true });
  fs.writeFileSync(path.join(root, 'deck.json'), JSON.stringify({ title: 't', slides: [{ src: 'slides/a.html' }] }));
  fs.writeFileSync(path.join(root, 'slides', 'a.html'), '<h1>A</h1>');
  fs.writeFileSync(path.join(root, 'assets', 'theme.css'), 'h1{color:red}');
  return root;
}

test('snapshot detects file edits, additions, deletions; ignores temp/backup/dot files', (t) => {
  const root = fixture(t);
  let hits = 0;
  const w = new DeckWatcher(root, { onChange: () => { hits++; } });
  w.start();
  t.after(() => w.stop());
  assert.equal(w.check(), false);
  // edit slide
  fs.appendFileSync(path.join(root, 'slides', 'a.html'), '<p>more</p>');
  assert.equal(w.check(), true);
  assert.equal(hits, 1);
  assert.equal(w.check(), false);
  // edit asset
  fs.writeFileSync(path.join(root, 'assets', 'theme.css'), 'h1{color:blue}');
  assert.equal(w.check(), true);
  // add a new nested asset
  fs.mkdirSync(path.join(root, 'assets', 'img'));
  fs.writeFileSync(path.join(root, 'assets', 'img', 'x.svg'), '<svg/>');
  assert.equal(w.check(), true);
  // deletion
  fs.rmSync(path.join(root, 'assets', 'img', 'x.svg'));
  assert.equal(w.check(), true);
  // noise must not trigger
  fs.writeFileSync(path.join(root, 'slides', 'a.html.pd-abc.tmp'), 'partial');
  fs.writeFileSync(path.join(root, 'slides', 'a.html.tmp'), 'partial');
  fs.writeFileSync(path.join(root, 'slides', 'deck.swp'), 'partial');
  fs.writeFileSync(path.join(root, 'slides', 'Thumbs.db'), 'x');
  fs.mkdirSync(path.join(root, '.hidden'));
  fs.writeFileSync(path.join(root, '.hidden', 'x'), 'x');
  fs.mkdirSync(path.join(root, 'node_modules'));
  fs.writeFileSync(path.join(root, 'node_modules', 'x.js'), 'x');
  assert.equal(w.check(), false);
  assert.equal(hits, 4);
  // sync() makes current disk state the baseline (own save)
  fs.writeFileSync(path.join(root, 'slides', 'a.html'), 'own save');
  w.sync();
  assert.equal(w.check(), false);
  w.stop();
  fs.writeFileSync(path.join(root, 'slides', 'a.html'), 'after stop');
  assert.equal(w.check(), false);
});

test('watcher fires on real external writes and debounces bursts', async (t) => {
  const root = fixture(t);
  let hits = 0;
  let firstResolve;
  const first = new Promise((resolve) => { firstResolve = resolve; });
  const w = new DeckWatcher(root, { debounceMs: 40, pollMs: 120, onChange: () => { hits++; firstResolve(); } });
  w.start();
  t.after(() => w.stop());
  // simulate an AI writing several files in a burst
  fs.writeFileSync(path.join(root, 'slides', 'a.html'), '<h1>AI v2</h1>');
  fs.writeFileSync(path.join(root, 'assets', 'theme.css'), 'h1{color:green}');
  fs.writeFileSync(path.join(root, 'slides', 'b.html'), '<h1>B</h1>');
  await Promise.race([first, new Promise((_, rej) => setTimeout(() => rej(new Error('watcher did not fire')), 5000))]);
  // let the burst settle: one edit version, not one callback per file
  await new Promise((r) => setTimeout(r, 400));
  assert.ok(hits >= 1 && hits <= 3, 'callback count in a burst should stay small, got ' + hits);
  assert.match(w.snapshot(), /slides\/b\.html\|\d+\|\d+/);
});
