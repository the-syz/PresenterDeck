'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { packDeck } = require('../src/pack/pack');
const { readSingle, isSingleHtml, materialize } = require('../src/pack/container');
const { loadDeck } = require('../src/main/deck');
const { SingleStore } = require('../src/main/single-project');
const { SingleFileWatcher } = require('../src/main/deck-watcher');
const root = path.join(__dirname, '..');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('single HTML is the editable project: unpack, save in place, external repack syncs', (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-single-store-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const single = path.join(tmp, '你好 发布会.html');
  packDeck(path.join(root, 'examples/product-launch'), single);
  assert.equal(isSingleHtml(single), true);
  const store = new SingleStore(path.join(tmp, 'cache'));
  const project = store.ensure(single);
  assert.ok(project.workDir.startsWith(path.join(tmp, 'cache')));
  assert.equal(loadDeck(project.workDir).slides.length, 12);
  const raw = JSON.parse(fs.readFileSync(path.join(project.workDir, 'deck.json'), 'utf8'));
  raw.title = '编辑器保存后的标题';
  raw.slides[0].notes = '新的演讲者备注';
  fs.writeFileSync(path.join(project.workDir, 'deck.json'), JSON.stringify(raw, null, 2));
  const pack = project.saveToSingle();
  assert.equal(pack.output, single);
  const saved = readSingle(single);
  assert.equal(saved.bundle.deck.title, '编辑器保存后的标题');
  assert.equal(saved.bundle.deck.slides[0].notes, '新的演讲者备注');
  assert.equal(project.syncFromSingle(), false, 'our own save must not look like an external edit');

  // Simulate another tool (AI) repacking the same path from a separate folder.
  const other = path.join(tmp, 'ai-folder');
  const minimal = path.join(tmp, 'minimal-for-ai.html');
  packDeck(path.join(root, 'examples/minimal-3p'), minimal);
  materialize(readSingle(minimal).bundle, other);
  const raw2 = JSON.parse(fs.readFileSync(path.join(other, 'deck.json'), 'utf8'));
  raw2.title = 'AI 热更新的标题';
  fs.writeFileSync(path.join(other, 'deck.json'), JSON.stringify(raw2, null, 2));
  packDeck(other, single);
  assert.equal(project.syncFromSingle(), true);
  const fresh = loadDeck(project.workDir);
  assert.equal(fresh.title, 'AI 热更新的标题');
  assert.equal(fresh.slides.length, 3);
  assert.equal(project.syncFromSingle(), false);
});

test('single-file watcher sees atomic replace and ignores self saves', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-single-watch-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const single = path.join(tmp, 'deck.html');
  packDeck(path.join(root, 'examples/minimal-3p'), single);
  let hits = 0;
  const watcher = new SingleFileWatcher(single, { onChange: () => { hits++; }, debounceMs: 30, pollMs: 40 });
  watcher.start();
  t.after(() => watcher.stop());
  await wait(140);
  assert.equal(hits, 0);
  packDeck(path.join(root, 'examples/minimal-3p'), single);
  await wait(260);
  assert.equal(hits, 1);
  watcher.sync();
  packDeck(path.join(root, 'examples/minimal-3p'), single);
  watcher.sync(); // the app syncs immediately after its own atomic save
  await wait(200);
  assert.equal(hits, 1, 'our own save is absorbed by sync and is not external');
});

test('older single files with the payload in <head> are still recognized', (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-single-legacy-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const legacy = path.join(tmp, 'legacy.html');
  // 上一版把 payload 放在 <head> 开头、正文在尾部；当前版 payload 在文件末尾。
  fs.writeFileSync(legacy, '<!doctype html><html><head><meta name="pd-format" content="presenterdeck-single/1">' +
    '<script id="pd-payload" type="application/octet-stream">AA==</script></head><body>' + 'x'.repeat(100000) + '</body></html>');
  assert.equal(isSingleHtml(legacy), true);

  const current = path.join(tmp, 'current.html');
  packDeck(path.join(root, 'examples/minimal-3p'), current);
  assert.equal(isSingleHtml(current), true);
  const bundle = readSingle(current).bundle;
  assert.equal(bundle.deck.slides.length, 3);
  assert.equal(readSingle(current).htmlHash.length, 64);
});
