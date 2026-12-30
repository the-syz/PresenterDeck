'use strict';
const $ = (sel) => document.querySelector(sel);
let state = null;
let sourceKind = null; // 'ppt' | 'html'

// a deck and a ppt are mutually exclusive: picking one clears the other
function setSource(kind, value) {
  if (kind === 'ppt') { pptFile = value || ''; deckFolder = ''; }
  else { deckFolder = value || ''; pptFile = ''; }
  sourceKind = value ? kind : null;
  render();
}
let pptFile = '';
let deckFolder = '';
let busy = false;
let toastTimer = null;

document.getElementById('editDeckBtn').onclick = async () => {
  try {
    if (state?.session) { toast('请先结束放映，再编辑演示文件', true); return; }
    const folder = sourceKind === 'html' && deckFolder && !/\.pdf$/i.test(deckFolder) ? deckFolder : await pd.chooseSingle();
    if (folder) await pd.editDeck(folder);
  } catch (error) { toast(error.message, true); }
};

function toast(msg, isError) {
  const el = $('#toast');
  el.hidden = false;
  el.textContent = msg;
  el.classList.toggle('error', !!isError);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, isError ? 9000 : 4200);
}

function setBusy(v, label) {
  busy = v;
  const b = $('#startBtn');
  b.disabled = v || !canStart();
  b.textContent = v ? (label || '正在准备…') : '开始放映';
  document.body.style.cursor = v ? 'progress' : '';
}

function canStart() {
  if (!sourceKind) return false;
  if (sourceKind === 'ppt') return !!pptFile;
  return !!deckFolder;
}

function displayLabelFor(screenCount, monitors, layout) {
  const mode = (layout && layout.mode) || (screenCount > 1 ? 'extend' : 'single');
  const connected = (monitors && (monitors.connectedCount || monitors.monitorCount)) || screenCount;
  if (mode === 'extend' || screenCount > 1) return { text: screenCount + ' 块屏 · 扩展显示', cls: 'ok' };
  if (mode === 'clone') return { text: '复制模式 · 1 块屏', cls: 'warn' };
  if (connected >= 2) return { text: '1 块屏 · 另一块未扩展', cls: 'warn' };
  return { text: '1 块屏 · 单屏放映', cls: '' };
}

function displaysLabel(monitors, layout) {
  return displayLabelFor(state.displays.length, monitors, layout);
}

function render() {
  if (!state) return;
  $('#adminBanner').hidden = !(state.host && state.host.elevated);
  const mon = state.monitors || {};
  const pill = $('#displayPill');
  const lbl = displaysLabel(mon, state.layout);
  pill.textContent = lbl.text;
  pill.className = 'display-pill ' + (lbl.cls || '');

  // screen chips
  const list = $('#screenList');
  list.innerHTML = '';
  for (const d of state.displays) {
    const chip = document.createElement('div');
    chip.className = 'screen-chip' + (d.primary ? ' primary' : '');
    chip.innerHTML = '<b>' + d.width + '×' + d.height + '</b>' + (d.primary ? ' · 主屏' : '') + ' @' + d.x + ',' + d.y;
    list.appendChild(chip);
  }

  // selects
  const aud = $('#audienceSel');
  const pres = $('#presenterSel');
  const keepA = aud.value, keepP = pres.value;
  aud.innerHTML = '';
  pres.innerHTML = '';
  for (const d of state.displays) {
    const o1 = document.createElement('option');
    o1.value = String(d.id);
    const virt1 = /Sharing|Virtual|GameViewer|Indirect|基础显示/i.test(d.label || '');
    o1.textContent = (d.primary ? '主屏' : '副屏') + ' ' + d.width + '×' + d.height + (virt1 ? ' · 投屏器' : '');
    aud.appendChild(o1);
    const o2 = o1.cloneNode(true);
    pres.appendChild(o2);
  }
  if (state.displays.length > 1) {
    const o = document.createElement('option');
    o.value = '';
    o.textContent = '不显示演讲者视图';
    pres.appendChild(o);
  } else {
    const o = document.createElement('option');
    o.value = '';
    o.textContent = '（单屏：不显示）';
    pres.appendChild(o);
  }
  if (state.layout.audienceId != null) aud.value = String(state.layout.audienceId);
  else if (keepA) aud.value = keepA;
  pres.value = state.layout.presenterId != null ? String(state.layout.presenterId) : '';

  const single = state.layout.singleScreen;
  $('#swapBtn').disabled = single;
  $('#swapBtn').title = single ? '只有一个桌面，无法交换；请先把两块屏设为“扩展”' : '播放中把观众屏和演讲者屏对调';
  const screenName = (id) => {
    const d = (state.displays || []).find((x) => x.id === id);
    if (!d) return '（未选择）';
    const virt = /Sharing|Virtual|GameViewer|Indirect|基础显示/i.test(d.label || '');
    return (d.primary ? '主屏 ' : '副屏 ') + d.width + '×' + d.height + (virt ? ' · 投屏器' : '');
  };
  let mode = (state.layout && state.layout.mode) || 'single';
  if (mode === 'dual') mode = 'extend';
  const connected = (state.monitors && (state.monitors.connectedCount || state.monitors.monitorCount)) || state.displays.length;
  const activeDev = (state.monitors && state.monitors.activeDevice) || '';
  const devText = /DISPLAY2/i.test(activeDev) ? '副屏/投影' : (activeDev ? '主屏' : '当前屏');
  $('#screenHint').textContent = {
    extend: '观众屏：' + screenName(state.layout.audienceId) + '；演讲者屏：' + screenName(state.layout.presenterId)
      + '。播放中可以用“交换屏幕”对调（像 PPT 的交换显示器）。',
    clone: '当前是 Windows 的“复制（镜像）”模式：两块物理屏共用一个桌面，只能单屏放映。'
      + '开始演示时会问你要不要临时切成“扩展”（结束自动恢复）；不切就只在当前屏全屏，需要演讲者视图请勾选设置里的“单屏时也显示演讲者窗口”。',
    single: connected >= 2
      ? '当前是“仅电脑屏幕 / 仅第二屏幕”模式（正在输出到' + devText + '）：另一个屏没有加入扩展桌面，只能单屏放映。'
        + '开始演示时会问你要不要临时切成“扩展”；不切就只在当前屏全屏。'
      : '当前只有一块可用屏幕：只做全屏放映。需要演讲者视图时，请在设置里勾选“单屏时也显示演讲者窗口”。',
  }[mode] || '';

  // 切入扩展时的即时反馈（不等切换结果先给用户看到）
  const displayBusy = !!state.displayBusy;
  if (displayBusy) {
    $('#screenHint').textContent = (state.displayBusyMsg || '正在切换显示模式…') + ' 屏幕会闪一下，请稍等';
  }
  $('#screenHint').classList.toggle('busy', displayBusy);
  ['startBtn', 'refreshBtn', 'swapBtn'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.disabled = busy || displayBusy;
  });

  // source paths
  $('#pptPath').textContent = pptFile || '未选择文件';
  $('#pptPath').classList.toggle('set', !!pptFile);
  $('#deckPath').textContent = deckFolder || '未选择网页演示';
  $('#deckPath').classList.toggle('set', !!deckFolder);
  $('#srcPpt').classList.toggle('selected', sourceKind === 'ppt');
  $('#srcHtml').classList.toggle('selected', sourceKind === 'html');

  // mirror (复制) notice: 只有在“显示只有一块桌面”时出现，且不阻塞操作
  const mn = state.mirrorNotice;
  const mb = $('#mirrorBanner');
  if (mb) {
    const show = !!mn && !window.__mirrorDismissed;
    mb.hidden = !show;
    if (show) {
      const isClone = mn.mode === 'clone';
      $('#mirrorTitle').textContent = isClone ? '当前是“复制”显示模式' : '当前只有一块桌面';
      $('#mirrorText').textContent = (isClone
        ? '大屏和平板是同一画面，演讲者视图出不来。点“尝试切到扩展”，或在接收端/按 Win+P 切扩展。'
        : '另一块屏没加入扩展桌面，观众画面和演讲者视图只能二选一。')
        + (mn.error ? (' ' + mn.error) : '');
      const ask = $('#mirrorAskBtn');
      if (ask) ask.hidden = mn.policy !== 'stay';
    }
  }

  // ppt issue banner
  const issue = state.pptIssue;
  const banner = $('#pptBanner');
  if (banner) {
    banner.hidden = !issue;
    if (issue) {
      $('#pptBannerTitle').textContent = issue.blocked ? 'PowerPoint 被弹窗挡住了' : 'PowerPoint 没能启动';
      $('#pptBannerText').textContent = issue.blocked
        ? ((issue.dialogTitle || '对话框') + ' · 在 PowerPoint 里关掉对话框、把文件打开着，再点“重新接入”；动画与切换效果都会保留。')
        : (issue.message || '');
    }
  }
  // live session
  const s = state.session;
  const live = $('#liveBox');
  const startBtn = $('#startBtn');
  const stopBtn = $('#stopBtn');
  if (s) {
    live.hidden = false;
    startBtn.hidden = true;
    stopBtn.hidden = false;
    const total = s.kind === 'ppt' ? s.slides : (s.total || s.deck.slides.length);
    const page = s.kind === 'ppt' ? s.position : s.index;
    $('#liveTitle').textContent = s.kind === 'ppt'
      ? ('PPT 放映中 · ' + (s.engine === 'wps' ? 'WPS' : 'PowerPoint') + ' · ' + basename(s.file))
      : ('网页演示 · ' + s.deck.title);
    $('#livePage').textContent = page + ' / ' + total + (s.kind === 'html' && s.step ? ' · 步骤 ' + s.step : '');
    const note = s.kind === 'ppt' ? (s.notes || [])[page - 1] : (s.deck.slides[page - 1] || {}).notes;
    $('#liveNotes').textContent = note || '（这一页没有备注）';
  } else {
    live.hidden = true;
    startBtn.hidden = false;
    stopBtn.hidden = true;
  }
  startBtn.disabled = busy || displayBusy || !canStart();

  // settings
  $('#setPresenterSingle').checked = !!state.settings.presenterOnSingleScreen;
  $('#setInteractMirror').checked = !!state.settings.interactMirrorOnly;
  $('#setMirror').value = state.settings.mirrorPolicy;
  $('#setEngine').value = state.settings.pptEngine;
  $('#setPptLive').checked = state.settings.pptLive === true;
  $('#setRestore').checked = !!state.settings.restoreDisplayMode;
  $('#setNotesFont').value = state.settings.notesFontSize;
}

function basename(p) {
  if (!p) return '';
  return p.split(/[\\/]/).pop();
}

async function loadFromPath(p) {
  const r = await pd.preparePath(p);
  if (r && r.ok) {
    setSource(r.kind === 'ppt' ? 'ppt' : 'html', r.value);
    const label = r.kind === 'ppt' ? 'PPT' : ((r.single ? '单文件网页演示' : '网页演示') + (r.slides ? '（' + r.slides + ' 页）' : ''));
    toast('已载入' + label + '：' + (r.title || '') + ' — 点“开始放映”');
    return true;
  }
  toast('无法打开：' + ((r && r.error) || p), true);
  return false;
}

async function refresh() {
  try {
    state = await pd.getState();
    const s0 = state.session || null;
    const liveDeckFolder = s0 ? (s0.folder || (s0.deck && s0.deck.folder) || '') : '';
    if (s0 && s0.kind !== 'ppt') {
      // a web deck is live: the ppt slot must not keep an older file around
      deckFolder = liveDeckFolder || deckFolder;
      pptFile = '';
      sourceKind = 'html';
    } else if (s0 && s0.kind === 'ppt') {
      pptFile = s0.file || pptFile;
      deckFolder = '';
      sourceKind = 'ppt';
    } else {
      // restore only the source that was actually used last, never both cards at once
      const lastKind = state.settings.lastSourceKind || '';
      if (lastKind === 'ppt' && !pptFile && !deckFolder) {
        pptFile = state.settings.lastPptFile || '';
        sourceKind = 'ppt';
      } else if (lastKind === 'html' && !pptFile && !deckFolder) {
        deckFolder = state.settings.lastDeckFolder || '';
        sourceKind = 'html';
      }
    }
    render();
  } catch (e) {
    toast('读取状态失败：' + e.message, true);
  }
}

function bind() {
  $('#refreshBtn').onclick = async () => {
    await pd.refreshDisplays();
    await refresh();
    toast('已刷新屏幕信息');
  };
  const attachBtn = $('#pptAttachBtn');
  if (attachBtn) {
    attachBtn.onclick = async () => {
      const btn = attachBtn;
      btn.disabled = true; btn.textContent = '正在接入…';
      const r = await pd.attachPpt((state && state.pptIssue && state.pptIssue.file) || pptFile || null);
      btn.disabled = false; btn.textContent = '重新接入已打开的 PowerPoint';
      if (!r || !r.ok) toast('接入失败：' + ((r && r.error) || '未知错误'), true);
      else toast('已接入 PowerPoint，正在开始放映');
      await refresh();
    };
    $('#pptPdfBtn').onclick = () => pd.choosePdf();
    $('#pptDiagBtn').onclick = async () => {
      try {
        const r = await pd.diagnostics();
        if (r && r.copied) toast('诊断信息已复制到剪贴板，直接粘贴给我即可');
        else toast('已写入 ' + ((r && r.file) || 'media/diagnostics.json') + '，把它发我即可');
      } catch (e) {
        toast('生成诊断信息失败：' + (e && e.message ? e.message : e), true);
      }
    };
    $('#pptDismissBtn').onclick = () => pd.dismissPptIssue().then(refresh);
  }

  $('#swapBtn').onclick = async () => {
    const ok = await pd.swapScreens();
    if (!ok) toast('只有两块屏时才能交换', true);
    else toast('已交换观众屏与演讲者屏');
    setTimeout(refresh, 300);
  };
  const setSettingsOpen = (open) => {
    $('#settingsPanel').hidden = !open;
    $('#settingsBtn').setAttribute('aria-expanded', open ? 'true' : 'false');
  };
  $('#settingsBtn').onclick = () => setSettingsOpen($('#settingsPanel').hidden);
  $('#closeSettings').onclick = () => setSettingsOpen(false);

  $('#pickPptBtn').onclick = async () => {
    const f = await pd.choosePpt();
    if (f) setSource('ppt', f);
  };
  $('#pickDeckBtn').onclick = async () => {
    const d = await pd.chooseDeck();
    if (d) setSource('html', d);
  };
  const pickSingleBtn = $('#pickSingleBtn');
  if (pickSingleBtn) pickSingleBtn.onclick = async () => {
    const f = await pd.chooseSingle();
    if (f) await loadFromPath(f);
  };
  $('#pickPdfBtn').onclick = async () => {
    const f = await pd.choosePdf();
    if (f) setSource('html', f);
  };

  // ---- drag & drop: pptx / pdf / deck folder / index.html ----
  let dragDepth = 0;
  const pasteFromClipboard = async () => {
    const list = await pd.pasteFiles();
    if (!list || !list.length) { toast('剪贴板里没有文件：先在资源管理器里复制文件/文件夹', true); return; }
    for (const p of list) { if (await loadFromPath(p)) return; }
  };
  for (const id of ['pastePptBtn', 'pasteDeckBtn']) {
    const b = document.getElementById(id);
    if (b) b.addEventListener('click', pasteFromClipboard);
  }
  $('#adminPasteBtn').addEventListener('click', pasteFromClipboard);

  window.addEventListener('paste', (e) => {
    const txt = String((e.clipboardData && e.clipboardData.getData('text')) || '').trim();
    if (txt) return; // let text paste behave normally
    pd.pasteFiles().then((list) => { if (list && list.length) loadFromPath(list[0]); });
  });

  const mask = $('#dropMask');
  const showMask = (on) => { if (mask) mask.hidden = !on; };
  window.addEventListener('dragenter', (e) => {
    if (!e.dataTransfer) return;
    try { pd.logDrop('dragenter types=' + Array.from(e.dataTransfer.types || []).join(',')); } catch (err) { }
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault(); dragDepth++; showMask(true);
  });
  window.addEventListener('dragover', (e) => {
    if (!e.dataTransfer || !e.dataTransfer.types.includes('Files')) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'copy';
  });
  window.addEventListener('dragleave', (e) => {
    if (!e.dataTransfer || !e.dataTransfer.types.includes('Files')) return;
    e.preventDefault(); dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) showMask(false);
  });
  window.addEventListener('drop', async (e) => {
    if (!e.dataTransfer) return;
    e.preventDefault(); dragDepth = 0; showMask(false);
    const files = Array.from(e.dataTransfer.files || []);
    try {
      pd.logDrop('drop files=' + files.length + ' ' + files.map((f) => {
        let p = '';
        try { p = pd.pathForFile(f); } catch (err) { p = '(throw)'; }
        return JSON.stringify({ name: f.name, size: f.size, type: f.type, path: p });
      }).join(' | ').slice(0, 300));
    } catch (err) { }
    if (!files.length) { toast('没有识别到文件路径', true); return; }
    for (const f of files) {
      const p = pd.pathForFile(f);
      if (!p) continue;
      if (await loadFromPath(p)) return;
      return;
    }
    toast('拖进来的内容没有可用的本地路径（可能来自聊天窗口），请从资源管理器拖入文件或文件夹', true);
  });
  $('#srcPpt').onclick = () => { if (pptFile) { sourceKind = 'ppt'; render(); } };
  $('#srcHtml').onclick = () => { if (deckFolder) { sourceKind = 'html'; render(); } };

  $('#startBtn').onclick = async () => {
    if (!canStart() || busy) return;
    setBusy(true, sourceKind === 'ppt' ? '正在启动 PowerPoint…' : '正在准备网页…');
    try {
      if (sourceKind === 'ppt') await pd.openPpt(pptFile);
      else if (/\.pdf$/i.test(deckFolder || '')) await pd.openPdf(deckFolder);
      else await pd.openDeck(deckFolder);
      toast('演示已开始');
    } catch (e) {
      const msg = String((e && (e.message || e)) || e);
      if (/PPT_LIVE_DISABLED/.test(msg)) {
        toast('PPT 真放映已暂停（实验功能，拉起 PowerPoint 很慢）。可在设置里勾选「启用 PPT 真放映」，或把 PPT 导出成 PDF 后用「播放 PDF…」。', true);
      } else {
        toast('启动失败：' + msg, true);
      }
    } finally {
      setBusy(false);
      await refresh();
    }
  };

  $('#stopBtn').onclick = async () => {
    await pd.stop();
    await refresh();
  };

  $('#audienceSel').onchange = async () => {
    await pd.setSettings({ audienceDisplay: Number($('#audienceSel').value) });
    await refresh();
  };
  $('#presenterSel').onchange = async () => {
    const v = $('#presenterSel').value;
    await pd.setSettings({ presenterDisplay: v === '' ? -1 : Number(v) });
    await refresh();
  };

  $('#setPresenterSingle').onchange = async () => { await pd.setSettings({ presenterOnSingleScreen: $('#setPresenterSingle').checked }); await refresh(); };
  $('#setInteractMirror').onchange = async () => { await pd.setSettings({ interactMirrorOnly: $('#setInteractMirror').checked }); await refresh(); };
  $('#setMirror').onchange = async () => { await pd.setSettings({ mirrorPolicy: $('#setMirror').value }); await refresh(); };
  $('#setEngine').onchange = async () => { await pd.setSettings({ pptEngine: $('#setEngine').value }); await refresh(); };
  const clearSlot = async (kind) => {
    if (kind === 'ppt') { pptFile = ''; } else { deckFolder = ''; }
    if (sourceKind === kind) sourceKind = null;
    try { await pd.setSettings({ lastSourceKind: '', lastPptFile: pptFile || '', lastDeckFolder: deckFolder || '' }); } catch (e) { }
    await refresh();
  };
  $('#clearPptBtn').onclick = () => clearSlot('ppt');
  $('#clearDeckBtn').onclick = () => clearSlot('html');

  $('#setPptLive').onchange = async () => { await pd.setSettings({ pptLive: $('#setPptLive').checked }); await refresh(); };
  $('#setRestore').onchange = async () => { await pd.setSettings({ restoreDisplayMode: $('#setRestore').checked }); await refresh(); };
  $('#setNotesFont').oninput = async () => { await pd.setSettings({ notesFontSize: Number($('#setNotesFont').value) }); };

  document.querySelectorAll('.live-controls button').forEach((b) => {
    b.onclick = async () => {
      const act = b.dataset.act;
      const s = state && state.session;
      if (!s) return;
      try {
        if (act === 'next') await pd.next();
        else if (act === 'prev') await pd.prev();
        else if (act === 'presenter') await pd.openPresenter();
        else if (act === 'black') await pd.overlay('black');
        else if (act === 'ink') await pd.overlay('ink');
        else if (act === 'clear') await pd.overlay('clear');
        setTimeout(refresh, 200);
      } catch (e) { toast(e.message, true); }
    };
  });

  pd.onState((s) => {
    state = s;
    // 从控制台外部（CLI / 拖入 / 打开）开始的演示：同步内容卡片，避免还显示“未选择”
    const live = s && s.session;
    if (live && live.kind !== 'ppt' && live.deck && live.deck.folder) {
      deckFolder = live.deck.folder; pptFile = ''; sourceKind = 'html';
    } else if (live && live.kind === 'ppt' && live.file) {
      pptFile = live.file; deckFolder = ''; sourceKind = 'ppt';
    }
    render();
  });
  pd.onFrame((f) => { /* console keeps a small preview optional */ });
}

bind();
refresh();

  const mirrorTry = $('#mirrorTryBtn');
  if (mirrorTry) mirrorTry.onclick = async () => {
    mirrorTry.disabled = true;
    const r = await pd.tryExtend();
    mirrorTry.disabled = false;
    toast(r && r.ok ? '已切到扩展显示' : ((r && r.sw && r.sw.error) || '请按 Win+P 选择扩展'), !(r && r.ok));
  };
  const mirrorAsk = $('#mirrorAskBtn');
  if (mirrorAsk) mirrorAsk.onclick = async () => {
    await pd.setSettings({ mirrorPolicy: 'ask' });
    toast('已改回“每次询问”');
  };
  const mirrorDismiss = $('#mirrorDismissBtn');
  if (mirrorDismiss) mirrorDismiss.onclick = () => { window.__mirrorDismissed = true; refresh(); };
