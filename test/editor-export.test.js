'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EditorModel } = require('../src/main/editor-model');
const { suggestedSinglePath, resolveSingleTarget, exportDeckFromEditor, isFilesystemRoot } = require('../src/main/editor-export');
const { packDeck } = require('../src/pack/pack');
const { readSingle, isSingleHtml, materialize, ensureDir } = require('../src/pack/container');

const root = path.join(__dirname, '..');

test('editor export suggests a safe sibling path and rejects destinations inside the source', (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-export-path-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const folder = path.join(tmp, '报告');
  fs.mkdirSync(folder);
  assert.equal(suggestedSinglePath(folder, '  Q3: A/B?  '), path.join(tmp, 'Q3_ A_B_.html'));
  assert.equal(suggestedSinglePath(folder, 'CON'), path.join(tmp, '_CON.html'));
  assert.equal(suggestedSinglePath(folder, '...'), path.join(tmp, '演示.html'));
  assert.equal(resolveSingleTarget(folder, path.join(tmp, 'out')), path.join(tmp, 'out.html'));
  assert.equal(resolveSingleTarget(folder, path.join(tmp, 'out.htm')), path.join(tmp, 'out.htm'));
  assert.throws(() => resolveSingleTarget(folder, path.join(folder, 'out.html')), /文件夹以外/);
  assert.equal(fs.existsSync(path.join(folder, 'out.html')), false);
  assert.throws(() => resolveSingleTarget(folder, path.join(folder, 'nested', '报告')), /文件夹以外/);
  assert.equal(fs.existsSync(path.join(folder, 'nested')), false);
});

test('editor exports its saved draft to one self-contained HTML without changing the folder workflow', (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-export-editor-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const folder = path.join(tmp, 'deck');
  fs.mkdirSync(path.join(folder, 'slides'), { recursive: true });
  for (const name of ['deck.json', 'slides/01.html', 'slides/02.html', 'slides/03.html']) {
    fs.copyFileSync(path.join(root, 'examples/minimal-3p', name), path.join(folder, name));
  }
  const model = new EditorModel(folder);
  model.edit(1, { kind: 'notes', value: '导出草稿备注' });
  const heading = model.state(1).nodes.find((n) => n.tag === 'h1');
  model.edit(1, { kind: 'text', id: heading.id, value: '导出草稿标题' });
  assert.equal(model.dirty(), true);

  const output = path.join(tmp, '导出 成品');
  const { backup, pack } = exportDeckFromEditor(model, output);
  assert.ok(backup);
  assert.equal(model.dirty(), false);
  assert.equal(pack.output, output + '.html');
  assert.equal(pack.pages, 3);
  assert.deepEqual(pack.missing, []);
  assert.equal(isSingleHtml(output + '.html'), true);
  assert.match(fs.readFileSync(path.join(folder, 'slides/01.html'), 'utf8'), /导出草稿标题/);
  const saved = readSingle(output + '.html').bundle;
  assert.equal(saved.deck.slides[0].notes, '导出草稿备注');
  assert.match(saved.files['slides/01.html'].data, /导出草稿标题/);
  assert.equal(fs.existsSync(path.join(folder, '导出 成品.html')), false);
});

test('packing and unpacking into an existing directory never recreate that directory', (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-export-existing-dir-'));
  const unpacked = path.join(tmp, 'unpacked');
  fs.mkdirSync(unpacked);
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

  // Windows returns EPERM when asked to mkdir an existing drive root (e.g.
  // H:\). Reproduce that contract for existing directories without writing
  // outside the test's temporary folder.
  const originalMkdir = fs.mkdirSync;
  fs.mkdirSync = function (target) {
    if (path.resolve(String(target)) === path.resolve(tmp)) {
      const err = new Error("EPERM: operation not permitted, mkdir '" + target + "'");
      err.code = 'EPERM';
      throw err;
    }
    return originalMkdir.apply(fs, arguments);
  };
  try {
    const output = path.join(tmp, 'presentation.html');
    const packed = packDeck(path.join(root, 'examples/minimal-3p'), output);
    assert.equal(packed.output, output);
    assert.equal(isSingleHtml(output), true);

    const written = materialize(readSingle(output).bundle, unpacked);
    assert.ok(written.includes('deck.json'));
    assert.ok(written.includes('slides/01.html'));
    assert.equal(fs.existsSync(path.join(unpacked, 'deck.json')), true);
  } finally {
    fs.mkdirSync = originalMkdir;
  }
});

test('ensureDir still creates missing nested directories and rejects a file destination', (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-export-ensure-dir-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const nested = path.join(tmp, 'new', 'nested');
  assert.equal(ensureDir(nested), path.resolve(nested));
  assert.equal(fs.statSync(nested).isDirectory(), true);
  const file = path.join(tmp, 'not-a-directory.txt');
  fs.writeFileSync(file, 'x');
  assert.throws(() => ensureDir(file), (err) => err.code === 'ENOTDIR' && /不是文件夹/.test(err.message));
});

test('a folder directly under a drive root suggests Documents instead of an unwritable root target', (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-export-root-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const root = path.parse(tmp).root;
  const folderAtRoot = path.join(root, 'pd-root-deck-' + process.pid);
  const docs = path.join(tmp, 'Documents');
  const suggested = suggestedSinglePath(folderAtRoot, '月桂计划 · 内部发布会', docs);
  assert.equal(isFilesystemRoot(root), true);
  assert.equal(path.dirname(suggested), path.resolve(docs));
  assert.equal(path.basename(suggested), '月桂计划 · 内部发布会.html');
  assert.equal(isFilesystemRoot(path.dirname(suggested)), false);
  // Without an explicit folder (e.g. non-Electron callers) fall back to the user's Documents folder.
  const automatic = suggestedSinglePath(folderAtRoot, '报告');
  assert.equal(automatic, path.join(os.homedir(), 'Documents', '报告.html'));
  assert.notEqual(path.dirname(automatic), root);
  // Folders under ordinary directories still get a sibling next to the source folder.
  const nestedFolder = path.join(tmp, 'Decks', 'My Talk');
  assert.equal(suggestedSinglePath(nestedFolder, 'My Talk', docs), path.join(tmp, 'Decks', 'My Talk.html'));
});
