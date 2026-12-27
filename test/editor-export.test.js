'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EditorModel } = require('../src/main/editor-model');
const { suggestedSinglePath, resolveSingleTarget, exportDeckFromEditor } = require('../src/main/editor-export');
const { readSingle, isSingleHtml } = require('../src/pack/container');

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
