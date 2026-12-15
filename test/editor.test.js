'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const { EditorModel } = require('../src/main/editor-model');
const { elements } = require('../src/main/editor-model');
function fixture(t) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-editor-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  fs.writeFileSync(
    path.join(folder, 'deck.json'),
    JSON.stringify({
      title: '编辑测试',
      slides: [{ src: 'one.html', custom: 'keep' }],
    })
  );
  const source =
    '<!doctype html>\r\n<html><head><style>.x{color:red}</style></head><body><h1 class="x">原始 &amp; 标题</h1><p data-step="2" data-keep>自定义</p><div data-pd-edit-vars="--speed" style="--speed:2s">速度</div><script type="application/deck-notes">旧备注</script><script>window.keep="<h1>dont touch</h1>";</script></body></html>';
  fs.writeFileSync(path.join(folder, 'one.html'), source);
  return { folder, source, model: new EditorModel(folder) };
}
test('source edits preserve scripts, rich markup, escaping, history and backup', (t) => {
  const { folder, source, model } = fixture(t);
  const h = model.state().nodes.find((n) => n.tag === 'h1');
  model.edit(1, { kind: 'text', id: h.id, value: '新 <标题> & 内容' });
  assert.equal(
    model.sources.get(model.file(1)),
    source.replace('原始 &amp; 标题', '新 &lt;标题&gt; &amp; 内容')
  );
  model.edit(1, { kind: 'notes', value: '' });
  model.history('undo', 1);
  assert.equal(model.state().slides[0].notes, '旧备注');
  model.history('redo', 1);
  assert.equal(model.state().slides[0].notes, '');
  const backup = model.save();
  assert.equal(fs.readFileSync(path.join(backup, 'one.html'), 'utf8'), source);
  assert.equal(model.dirty(), false);
  assert.equal(
    JSON.parse(fs.readFileSync(path.join(folder, 'deck.json'))).slides[0]
      .custom,
    'keep'
  );
  assert.equal(
    require('../src/main/deck').loadDeck(folder).slides[0].notes,
    ''
  );
  assert.equal(
    model.state().nodes.find((n) => n.tag === 'h1').texts[0].value,
    '新 <标题> & 内容'
  );
});
test('motion and explicit parameters survive save, unsafe/custom changes rejected', (t) => {
  const { model } = fixture(t);
  let nodes = model.state().nodes;
  const h = nodes.find((n) => n.tag === 'h1');
  model.edit(1, {
    kind: 'motion',
    id: h.id,
    step: 4,
    effect: 'left',
    duration: 0.6,
    delay: 0.2,
  });
  nodes = model.state().nodes;
  const n = nodes.find((n) => n.tag === 'h1');
  assert.equal(n.attrs['data-pd-effect'], 'left');
  assert.equal(model.state().slides[0].steps, 4);
  assert.throws(
    () =>
      model.edit(1, {
        kind: 'motion',
        id: nodes.find((n) => n.tag === 'p').id,
        step: 1,
        effect: 'fade',
        duration: 1,
        delay: 0,
      }),
    /data-keep/
  );
  const d = nodes.find((n) => n.tag === 'div');
  model.edit(1, {
    kind: 'parameter',
    id: d.id,
    name: '--speed',
    value: '1.5s',
  });
  assert.match(model.sources.get(model.file(1)), /--speed:1.5s/);
  assert.throws(() =>
    model.edit(1, { kind: 'parameter', id: d.id, name: '--evil', value: '1' })
  );
  assert.equal(model.save() != null, true);
});
test('external edits are detected before writing any file', (t) => {
  const { folder, model } = fixture(t);
  model.edit(1, { kind: 'notes', value: '新备注' });
  fs.writeFileSync(path.join(folder, 'deck.json'), 'external');
  assert.throws(() => model.save(), /其他程序/);
  assert.equal(
    fs.readFileSync(path.join(folder, 'deck.json'), 'utf8'),
    'external'
  );
});
test('preview annotation and attribute edits preserve self-closing image paths', (t) => {
  const {folder, source}=fixture(t);
  fs.writeFileSync(path.join(folder,'one.html'),source.replace('</body>','<img src="x" /><img src=x/></body>'));
  const model=new EditorModel(folder);
  assert.deepEqual(elements(model.annotated(1)).filter(n=>n.tag==='img').map(n=>n.attrs.src),['x','x/']);
  const image=model.state().nodes.find(n=>n.tag==='img');
  model.edit(1,{kind:'motion',id:image.id,step:1,effect:'fade',duration:.4,delay:0});
  assert.equal(model.state().nodes.find(n=>n.tag==='img').attrs.src,'x');
});
