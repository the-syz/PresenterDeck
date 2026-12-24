'use strict';
const $ = (id) => document.getElementById(id),
  frame = $('canvas');
let state,
  index = 1,
  selected = null,
  step = 0,
  version = 0,
  pendingNotes = false,
  busy = false,
  noticeTimer = null;
function status(text) {
  $('status').textContent = text;
}
async function run(fn) {
  if (busy) return;
  busy = true;
  try {
    await fn();
  } catch (e) {
    status(e.message);
  } finally {
    busy = false;
  }
}
function fit() {
  if (!state) return;
  const r = $('stage').getBoundingClientRect(),
    scale = Math.min(r.width / state.width, r.height / state.height);
  frame.style.width = state.width + 'px';
  frame.style.height = state.height + 'px';
  frame.style.transform = `translate(${(r.width - state.width * scale) / 2}px,${(r.height - state.height * scale) / 2}px) scale(${scale})`;
}
function postStep() {
  const total = Number(state.slides[index - 1].steps) || 0;
  frame.contentWindow.postMessage(
    {
      type: 'pd:step',
      step: $('select').checked ? Math.max(100, total) : step,
      total,
      interactive: !!(state.slides[index - 1] && state.slides[index - 1].interactive),
    },
    location.origin
  );
  $('step').textContent = `预演步骤 ${step} / ${total}`;
}
function reload() {
  selected = null;
  $('fields').hidden = true;
  $('element').textContent = '选择页面元素';
  frame.src =
    state.base +
    '/' +
    state.slides[index - 1].rel
      .replaceAll('\\', '/')
      .split('/')
      .map(encodeURIComponent)
      .join('/') +
    '?pd-edit=1&v=' +
    ++version;
  fit();
}
function render(reloadPage = true) {
  $('title').textContent = state.title + ' · 编辑';
  document.title = (state.dirty ? '* ' : '') + state.title + ' · 编辑器';
  $('undo').disabled = !state.canUndo;
  $('redo').disabled = !state.canRedo;
  $('pages').replaceChildren();
  state.slides.forEach((s, i) => {
    const b = document.createElement('button');
    b.textContent = i + 1 + '. ' + s.title;
    b.className = i + 1 === index ? 'active' : '';
    b.onclick = () =>
      run(async () => {
        await flushNotes();
        index = i + 1;
        state = await editor.call('load', index);
        step = Number(state.slides[index - 1].steps) ? 1 : 0;
        render();
      });
    $('pages').append(b);
  });
  $('notes').value = state.slides[index - 1].notes || '';
  pendingNotes = false;
  const tr = state.slides[index - 1].transition || { type: 'none', duration: 0.5, easing: 'cubic-bezier(.4,0,.2,1)' };
  $('pageTransition').value = tr.type || 'none';
  $('pageDuration').value = tr.duration ?? 0.5;
  $('pageEasing').value = tr.easing || 'cubic-bezier(.4,0,.2,1)';
  if ($('pageEasing').selectedIndex < 0) $('pageEasing').value = 'cubic-bezier(.4,0,.2,1)';
  showNotice(state.notice || null);
  status(state.dirty ? '有未保存修改' : '所有修改已保存');
  if (reloadPage) reload();
}
function showNotice(n) {
  clearTimeout(noticeTimer);
  const box = $('liveNotice');
  if (!n || !n.message) { box.hidden = true; return; }
  box.hidden = false;
  box.className = 'live-notice ' + (n.type || '');
  $('liveNoticeText').textContent = n.message;
  $('liveReload').hidden = n.type !== 'conflict';
  if (n.type === 'reloaded' || n.type === 'assets') {
    noticeTimer = setTimeout(() => { box.hidden = true; }, 6000);
  }
}
async function flushNotes() {
  if (!pendingNotes) return;
  state = await editor.call('edit', index, {
    kind: 'notes',
    value: $('notes').value,
  });
  pendingNotes = false;
}
async function change(change) {
  await flushNotes();
  state = await editor.call('edit', index, change);
  render();
}
function select(node, el) {
  selected = node;
  $('fields').hidden = false;
  $('element').textContent = '所选元素：' + node.tag;
  $('textIndex').replaceChildren();
  node.texts.forEach((t, i) => {
    const o = document.createElement('option');
    o.value = i;
    o.textContent = t.value.trim().slice(0, 35);
    $('textIndex').append(o);
  });
  $('text').value = node.texts[0]?.value || '';
  $('applyText').disabled = !node.texts.length;
  $('motionStep').value = node.attrs['data-step'] ?? 1;
  $('effect').value = node.attrs['data-pd-effect'] || 'none';
  $('duration').value = node.attrs['data-pd-duration'] ?? 0.4;
  $('delay').value = node.attrs['data-pd-delay'] ?? 0;
  $('applyMotion').disabled = node.attrs['data-keep'] !== undefined;
  $('parameters').replaceChildren();
  const names = (node.attrs['data-pd-edit-vars'] || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (!names.length)
    $('parameters').textContent = '此元素未开放参数；原有复杂动画保持原样。';
  for (const name of names) {
    const label = document.createElement('label');
    label.textContent = name;
    const input = document.createElement('input');
    input.value = frame.contentWindow
      .getComputedStyle(el)
      .getPropertyValue(name)
      .trim();
    const b = document.createElement('button');
    b.textContent = '应用参数';
    b.onclick = () =>
      run(() =>
        change({
          kind: 'parameter',
          id: node.id,
          name,
          value: input.value.trim(),
        })
      );
    label.append(input, b);
    $('parameters').append(label);
  }
  frame.contentDocument
    .querySelectorAll('[data-pd-editor-id]')
    .forEach((e) => e.style.removeProperty('outline'));
  el.style.outline = '2px solid #36a9ff';
}
frame.addEventListener('load', () => {
  try {
    const doc = frame.contentDocument;
    const style = doc.createElement('style');
    style.textContent = '[data-pd-editor-id]:hover{outline:1px dashed #36a9ff}';
    doc.head.append(style);
    doc.addEventListener(
      'click',
      (e) => {
        if (!$('select').checked) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        const el = e.target.closest('[data-pd-editor-id]');
        const node = state.nodes.find((n) => n.id === el?.dataset.pdEditorId);
        if (node) select(node, el);
      },
      true
    );
    postStep();
  } catch (e) {
    status('页面加载失败：' + e.message);
  }
});
$('notes').oninput = () => {
  pendingNotes = true;
  editor.call('pending', true).catch((e) => status(e.message));
  status('备注尚未应用；保存或预演时会自动应用');
};
$('applyNotes').onclick = () =>
  run(async () => {
    await flushNotes();
    render(false);
  });
$('applyTransition').onclick = () =>
  run(async () => {
    await flushNotes();
    state = await editor.call('edit', index, {
      kind: 'transition',
      type: $('pageTransition').value,
      duration: Number($('pageDuration').value),
      easing: $('pageEasing').value,
    });
    render(false);
    status('页面切换已应用（未保存）；点“展示页预演”翻页查看效果');
  });
$('liveReload').onclick = () =>
  run(async () => {
    if (!confirm('将放弃当前未保存的修改，载入磁盘上的新版。继续？')) return;
    state = await editor.call('reloadDisk', index);
    render(true);
    status('已载入磁盘新版');
  });
$('applyText').onclick = () =>
  run(() =>
    change({
      kind: 'text',
      id: selected.id,
      textIndex: Number($('textIndex').value),
      value: $('text').value,
    })
  );
$('textIndex').onchange = () => {
  $('text').value = selected.texts[Number($('textIndex').value)]?.value || '';
};
$('applyMotion').onclick = () =>
  run(() =>
    change({
      kind: 'motion',
      id: selected.id,
      step: Number($('motionStep').value),
      effect: $('effect').value,
      duration: Number($('duration').value),
      delay: Number($('delay').value),
    })
  );
for (const direction of ['undo', 'redo'])
  $(direction).onclick = () =>
    run(async () => {
      await flushNotes();
      state = await editor.call('history', direction, index);
      render();
    });
async function save() {
  await flushNotes();
  state = await editor.call('save', index);
  render(false);
  if (state.backup) status('已保存；原文件备份：' + state.backup);
}
$('save').onclick = () => run(save);
for (const kind of ['audience', 'presenter', 'both'])
  $(kind).onclick = () =>
    run(async () => {
      await flushNotes();
      for (const type of kind === 'both' ? ['audience', 'presenter'] : [kind])
        await editor.call('preview', type, index);
      render(false);
    });
$('select').onchange = postStep;
$('next').onclick = () => {
  step = Math.min(Number(state.slides[index - 1].steps) || 0, step + 1);
  $('select').checked = false;
  postStep();
};
$('prev').onclick = () => {
  step = Math.max(0, step - 1);
  $('select').checked = false;
  postStep();
};
$('replay').onclick = () => {
  step = 0;
  $('select').checked = false;
  reload();
};
window.addEventListener('message', (e) => {
  if (e.source !== frame.contentWindow) return;
  if (e.data?.type === 'pd:ready') postStep();
  if (!$('select').checked && e.data?.type === 'pd:next') $('next').click();
  if (!$('select').checked && e.data?.type === 'pd:prev') $('prev').click();
});
window.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault();
    run(save);
  }
  if (
    (e.ctrlKey || e.metaKey) &&
    e.key.toLowerCase() === 'z' &&
    !['TEXTAREA', 'INPUT'].includes(e.target.tagName)
  ) {
    e.preventDefault();
    $(e.shiftKey ? 'redo' : 'undo').click();
  }
});
window.addEventListener('resize', fit);
if (window.editor.onState) {
  window.editor.onState((st) => {
    if (!st) return;
    const base = state && state.base;
    state = st;
    if (!state.base) state.base = base;
    if (state.index) index = state.index;
    step = Number(state.slides[index - 1].steps) ? Math.max(1, step || 1) : 0;
    render(true);
  });
  window.editor.onNotice((n) => showNotice(n));
}
run(async () => {
  state = await editor.call('load', index);
  render();
});
