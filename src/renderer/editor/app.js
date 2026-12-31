'use strict';
const $ = (id) => document.getElementById(id),
  stage = $('stage');
let state,
  index = 1,
  selected = null,
  step = 0,
  version = 0,
  pendingNotes = false,
  busy = false,
  noticeTimer = null,
  frame = $('canvas'),
  replayAnim = null;
function status(text) {
  $('status').textContent = text;
  $('status').title = text;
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
  const r = stage.getBoundingClientRect(),
    scale = Math.min(r.width / state.width, r.height / state.height);
  const transform = `translate(${(r.width - state.width * scale) / 2}px,${(r.height - state.height * scale) / 2}px) scale(${scale})`;
  // Both the outgoing snapshot and the incoming page (during a transition preview)
  // share the same letterboxed geometry; the wrapper layer carries the transition.
  for (const f of stage.querySelectorAll('.stage-frame')) {
    f.style.width = state.width + 'px';
    f.style.height = state.height + 'px';
    f.style.transform = transform;
  }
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
  finishReplay();
  selected = null;
  $('fields').hidden = true;
  $('element').textContent = '选择页面元素';
  frame.src = slideUrl();
  fit();
}
function slideUrl() {
  return (
    state.base +
    '/' +
    state.slides[index - 1].rel
      .replaceAll('\\', '/')
      .split('/')
      .map(encodeURIComponent)
      .join('/') +
    '?pd-edit=1&v=' +
    ++version
  );
}
function clearReplayAnimations(layer) {
  if (!layer) return;
  if (typeof layer.getAnimations === 'function') {
    for (const a of layer.getAnimations()) {
      try { a.cancel(); } catch { }
    }
  }
}
/** Settle (or cancel) an in-flight replay transition preview: drop the outgoing
 *  snapshot and keep the incoming frame as the active editor canvas. */
function finishReplay() {
  const a = replayAnim;
  if (!a) return;
  replayAnim = null;
  clearTimeout(a.loadTimer);
  try { if (a.ctl) a.ctl.cancel(); } catch { }
  clearReplayAnimations(a.layer);
  clearReplayAnimations(a.outLayer);
  if (a.layer) {
    a.layer.style.visibility = '';
    a.layer.style.zIndex = '';
    a.layer.style.pointerEvents = '';
  }
  if (a.outLayer) {
    const old = a.outLayer.querySelector('.stage-frame');
    if (old && old !== a.frame) old.removeAttribute('id');
    if (a.outLayer.parentNode) a.outLayer.remove();
  }
  // Other editor code and self-tests address the active canvas by id.
  if (a.frame && a.frame.id !== 'canvas') a.frame.id = 'canvas';
  stage.style.pointerEvents = '';
  stage.classList.remove('is-transitioning');
}
function currentTransition() {
  const raw = state && state.slides[index - 1] ? state.slides[index - 1].transition : null;
  const T = window.PDTransitions;
  if (T) return T.normalize(raw);
  return { type: raw && raw.type ? raw.type : 'none', duration: 0.5, easing: 'ease-out' };
}
function beginReplayAnimation(a) {
  if (replayAnim !== a) return;
  clearTimeout(a.loadTimer);
  const T = window.PDTransitions;
  try {
    a.ctl = T.play({
      incoming: a.layer,
      outgoing: a.outLayer,
      type: a.cfg.type,
      duration: a.cfg.duration,
      easing: a.cfg.easing,
      reverse: false,
    });
  } catch (e) {
    finishReplay();
    status('切换效果预演失败：' + e.message);
    return;
  }
  a.ctl.done.then(() => {
    if (replayAnim !== a) return;
    finishReplay();
    const label = (T && T.LABELS && T.LABELS[a.cfg.type]) || a.cfg.type;
    status(`已预演页面切换：${label} · ${a.cfg.duration}s${state && state.dirty ? '；有未保存修改' : ''}`);
  });
}
/** Replay this page. A non-hard-cut page transition is previewed between the old
 *  picture (outgoing snapshot) and a freshly loaded copy of this page (incoming). */
function replayPage() {
  step = 0;
  $('select').checked = false;
  const cfg = currentTransition();
  const T = window.PDTransitions;
  if (cfg.type === 'none' || !T || !stage || typeof T.play !== 'function') {
    reload();
    return;
  }
  finishReplay();
  selected = null;
  $('fields').hidden = true;
  $('element').textContent = '选择页面元素';
  const outLayer = frame.closest('.stage-layer');
  const layer = document.createElement('div');
  layer.className = 'stage-layer';
  layer.style.zIndex = '2';
  layer.style.visibility = 'hidden';
  const incoming = document.createElement('iframe');
  incoming.className = 'stage-frame';
  incoming.title = '编辑画布';
  incoming.setAttribute('sandbox', 'allow-scripts allow-same-origin');
  layer.append(incoming);
  outLayer.style.zIndex = '1';
  stage.append(layer);
  const a = { cfg, layer, outLayer, frame: incoming, ctl: null, loadTimer: null };
  replayAnim = a;
  frame = incoming;
  bindFrame(incoming);
  fit();
  stage.style.pointerEvents = 'none';
  stage.classList.add('is-transitioning');
  // If the page never finishes loading, don't leave the old snapshot frozen.
  a.loadTimer = setTimeout(() => {
    if (replayAnim !== a) return;
    finishReplay();
    status('页面加载超时，已取消切换效果预演');
  }, 15000);
  incoming.src = slideUrl();
}
function render(reloadPage = true) {
  $('title').textContent = state.title + ' · 编辑器';
  document.title = (state.dirty ? '* ' : '') + state.title + ' · 编辑器';
  $('undo').disabled = !state.canUndo;
  $('redo').disabled = !state.canRedo;
  $('packSingle').disabled = !!state.single;
  $('packSingle').textContent = state.single ? '已是单 HTML' : '打包为单 HTML…';
  $('packSingle').title = state.single
    ? '当前演示已经是单 HTML；修改后按保存即可写回原文件'
    : '保存当前修改，并导出为一个可独立分发的单 HTML 文件';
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
function bindFrame(f) {
  f.addEventListener('load', () => onFrameLoad(f));
}
function onFrameLoad(f) {
  // A superseded outgoing frame navigating to about:blank must not touch state.
  if (f !== frame) return;
  try {
    const doc = f.contentDocument;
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
    if (replayAnim && replayAnim.frame === f) {
      // The incoming page is ready (and already at the replayed step): uncover it
      // and play the configured transition between old and new pictures.
      replayAnim.layer.style.visibility = '';
      beginReplayAnimation(replayAnim);
    }
  } catch (e) {
    status('页面加载失败：' + e.message);
    if (replayAnim && replayAnim.frame === f) finishReplay();
  }
}
bindFrame(frame);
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
  if (state.pack) status('已保存到单文件：' + state.pack.output + '（' + state.pack.pages + ' 页，' + (state.pack.bytes / 1024 / 1024).toFixed(2) + ' MB）');
  else if (state.backup) status('已保存；原文件备份：' + state.backup);
}
$('save').onclick = () => run(save);
let exportPromptResolve = null;
function askExportTarget(defaultPath, errorText = '') {
  return new Promise((resolve) => {
    exportPromptResolve = resolve;
    const error = $('exportError'), input = $('exportPath');
    error.hidden = !errorText;
    error.textContent = errorText;
    input.value = defaultPath || '';
    $('exportDialog').hidden = false;
    setTimeout(() => {
      input.focus();
      input.select();
    }, 0);
  });
}
function finishExportPrompt(value) {
  if (!exportPromptResolve) return;
  const resolve = exportPromptResolve;
  exportPromptResolve = null;
  $('exportDialog').hidden = true;
  resolve(value);
}
function formatExportError(error) {
  const message = String((error && error.message) || error || '未知错误').replace(
    /^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/,
    ''
  );
  if (/EPERM|EACCES|operation not permitted|permission denied/i.test(message)) {
    return (
      '无法写入该位置：当前权限不足。请改选其他普通文件夹（不存在的子目录会自动创建）；' +
      '盘符根目录等受保护位置需要以管理员身份运行 PresenterDeck。\n' +
      message
    );
  }
  return message;
}
async function packSingle() {
  await flushNotes();
  let result = await editor.call('packSingle', index);
  if (result && result.needTarget) {
    let suggested = result.suggestedPath;
    let promptError = '';
    while (true) {
      const target = await askExportTarget(suggested, promptError);
      if (!target) {
        status('已取消打包');
        return;
      }
      try {
        result = await editor.call('packSingle', index, target);
        break;
      } catch (error) {
        suggested = target;
        promptError = formatExportError(error);
      }
    }
  }
  if (!result || result.canceled) return;
  state = result;
  render(false);
  showNotice(null);
  const pack = state.pack;
  if (!pack) return;
  if (pack.missing && pack.missing.length) {
    const detail = `单 HTML 已生成：${pack.output}。但有 ${pack.missing.length} 项本地引用未找到、未内嵌：${pack.missing.join('；')}`;
    status(`已打包为单 HTML；有 ${pack.missing.length} 项引用未找到，请检查提示`);
    showNotice({ type: 'error', message: detail });
  } else {
    status(`已保存源稿并打包为单 HTML：${pack.output}（${pack.pages} 页，${pack.files} 个文件，${(pack.bytes / 1024 / 1024).toFixed(2)} MB）`);
  }
}
$('packSingle').onclick = () => run(packSingle);
$('exportForm').onsubmit = (e) => {
  e.preventDefault();
  const value = $('exportPath').value.trim();
  if (!value) {
    const error = $('exportError');
    error.textContent = '请输入要保存的完整路径。';
    error.hidden = false;
    $('exportPath').focus();
    return;
  }
  finishExportPrompt(value);
};
$('exportCancel').onclick = () => finishExportPrompt(null);
$('exportPath').oninput = () => {
  $('exportError').hidden = true;
};
$('exportDialog').addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    finishExportPrompt(null);
  }
});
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
  replayPage();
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
