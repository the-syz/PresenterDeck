'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { EditorModel } = require('./editor-model');
const { DeckServer } = require('./deck');
const { DeckWatcher, SingleFileWatcher } = require('./deck-watcher');
const { isSingleHtml } = require('../pack/container');
const { actionForKey } = require('../shared/commands');
const { suggestedSinglePath, resolveSingleTarget, exportDeckFromEditor } = require('./editor-export');
const settings = require('./settings');
const i18n = require('../renderer/shared/i18n');
function uiText(text) { return settings.get('language') === 'en' ? i18n.t(text) : text; }
function registerEditor({ BrowserWindow, ipcMain, dialog, rendererDir, singleStore }) {
  const owners = new Map();
  ipcMain.handle('pd:editDeck', async (e, folder) => {
    let project = null;
    if (singleStore) {
      const abs = path.resolve(String(folder || ''));
      if (isSingleHtml(abs)) project = singleStore.ensure(abs);
      else project = singleStore.forWorkDir(abs);
    }
    const model = new EditorModel(project ? project.workDir : folder),
      previews = new Map();
    let index = 1,
      step = 0,
      revision = 0,
      ended = false,
      closing = false,
      pending = false,
      lastNotice = null,
      watcher = null;
    const server = new DeckServer({ rendererDir });
    const base = await server.start(model.deck);
    const original = server._handle.bind(server);
    server._handle = (req, res) => {
      const url = new URL(req.url, base);
      if (url.pathname.startsWith('/__editor/ui/')) {
        const name = url.pathname.slice('/__editor/ui/'.length);
        if (!/^(index.html|app.js|style.css)$/.test(name)) {
          res.writeHead(404).end();
          return;
        }
        res.setHeader(
          'Content-Type',
          name.endsWith('.js')
            ? 'text/javascript; charset=utf-8'
            : name.endsWith('.css')
              ? 'text/css; charset=utf-8'
              : 'text/html; charset=utf-8'
        );
        res.end(fs.readFileSync(path.join(rendererDir, 'editor', name)));
        return;
      }
      let decoded;
      try {
        decoded = decodeURIComponent(url.pathname).replaceAll('\\', '/');
      } catch {
        res.writeHead(400).end();
        return;
      }
      const n = model.deck.slides.findIndex(
        (s) => '/' + s.rel.replaceAll('\\', '/') === decoded
      );
      if (n >= 0) {
        let source = url.searchParams.has('pd-edit')
          ? model.annotated(n + 1)
          : model.sources.get(model.file(n + 1));
        // Existing kits remain untouched. Add the shared kit only for pages without one.
        if (!/deck-kit\.js/.test(source)) {
          if (!/hit-rules\.js/.test(source)) source += '\n<script src="/__pdeck/shared/hit-rules.js"></script>';
          source += '\n<script src="/__pdeck/shared/deck-kit.js"></script>';
        }
        source += '\n<script src="/__pdeck/shared/editor-motion.js"></script>';
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(source);
        return;
      }
      original(req, res);
    };
    const session = { model, server, previews };
    const deckState = () => ({
      ...model.deck,
      slides: model.state(index).slides,
    });
    function state() {
      const deck = deckState();
      return {
        settings: { notesFontSize: 20, interactMirrorOnly: false },
        layout: { singleScreen: true },
        session: {
          kind: 'html',
          single: !!project,
          deck,
          index,
          step,
          total: deck.slides.length,
          ended,
          notice: lastNotice,
        },
      };
    }
    const slideUrl = (n) => {
      if (n > model.deck.slides.length) return null;
      const u = server.slideUrl(n);
      if (!u) return null;
      return u + (u.includes('?') ? '&' : '?') + 'pd-preview=' + revision;
    };
    function broadcast() {
      const st = state(),
        slides = st.session.deck.slides;
      const msg = {
        index,
        step,
        url: slideUrl(index),
        nextUrl: slideUrl(index + 1),
        slide: slides[index - 1],
        nextSlide: slides[index],
        total: slides.length,
        width: model.deck.width,
        height: model.deck.height,
        ended,
        transition: slides[index - 1] ? slides[index - 1].transition : null,
      };
      for (const w of previews.values())
        if (!w.isDestroyed()) {
          w.webContents.send('pd:state', st);
          w.webContents.send('pd:slide', msg);
        }
    }
    function navigate(method, value) {
      const slides = deckState().slides,
        max = Number(slides[index - 1].steps) || 0;
      if (method === 'goto') {
        index = Math.max(1, Math.min(slides.length, Number(value) || 1));
        step = Number(slides[index - 1].steps) ? 1 : 0;
        ended = false;
      } else if (method === 'next') {
        if (ended) return;
        if (step < max) step++;
        else if (index < slides.length) {
          index++;
          step = Number(slides[index - 1].steps) ? 1 : 0;
        } else ended = true;
      } else if (method === 'prev') {
        if (ended) ended = false;
        else if (step > 1) step--;
        else if (index > 1) {
          index--;
          step = Number(slides[index - 1].steps) || 0;
        }
      }
      broadcast();
    }
    session.call = async (method, args) => {
      if (method === 'load') return { ...model.state(args[0] || 1), base };
      if (method === 'pending') {
        pending = !!args[0];
        return true;
      }
      if (method === 'edit') {
        const result = model.edit(args[0], args[1]);
        if (args[1].kind === 'notes') pending = false;
        revision++;
        broadcast();
        return { ...result, base };
      }
      if (method === 'history') {
        const result = model.history(args[0], args[1]);
        revision++;
        broadcast();
        return { ...result, base };
      }
      if (method === 'save') {
        const backup = model.save();
        if (project) {
          const pack = project.saveToSingle();
          if (watcher) watcher.sync();
          pending = false;
          revision++;
          broadcast();
          return { ...model.state(args[0]), base, backup, pack };
        }
        if (watcher) watcher.sync();
        pending = false;
        revision++;
        broadcast();
        return { ...model.state(args[0]), base, backup };
      }
      if (method === 'packSingle') {
        if (project) throw Error('当前演示已经是单 HTML；修改后请直接保存，软件会写回原文件。');
        if (!win || win.isDestroyed()) throw Error('编辑器窗口不可用。');
        let target = args[1] ? String(args[1]) : '';
        if (!target) {
          const picked = await dialog.showSaveDialog(win, {
            title: uiText('打包为单 HTML'),
            defaultPath: suggestedSinglePath(model.folder, model.deck.title),
            filters: [{ name: uiText('PresenterDeck 单 HTML 网页演示'), extensions: ['html', 'htm'] }],
          });
          if (picked.canceled || !picked.filePath) return { canceled: true };
          target = picked.filePath;
        }
        // Validate first so a bad destination is rejected before source files are saved.
        target = resolveSingleTarget(model.folder, target);
        const { backup, pack } = exportDeckFromEditor(model, target);
        if (watcher) watcher.sync();
        pending = false;
        revision++;
        broadcast();
        return { ...model.state(args[0]), base, single: false, backup, pack };
      }
      if (method === 'reloadDisk') {
        return { ...reloadFromDisk('manual'), base };
      }
      if (method === 'preview') {
        const kind = args[0];
        if (!['audience', 'presenter'].includes(kind))
          throw Error('未知预览类型');
        navigate('goto', args[1]);
        revision++;
        let w = previews.get(kind);
        if (w && !w.isDestroyed()) {
          w.show();
          w.focus();
          broadcast();
          return true;
        }
        w = new BrowserWindow({
          width: kind === 'presenter' ? 1180 : 960,
          height: 760,
          title: uiText(kind === 'presenter' ? '演讲者视图预演' : '展示页预演'),
          autoHideMenuBar: true,
          webPreferences: {
            backgroundThrottling: false,
            preload: path.join(__dirname, '../preload/editor-preview.js'),
            contextIsolation: true,
          },
        });
        previews.set(kind, w);
        owners.set(w.webContents.id, session);
        const previewId = w.webContents.id;
        w.on('closed', () => {
          owners.delete(previewId);
          previews.delete(kind);
        });
        w.webContents.on('will-navigate', (event) => event.preventDefault());
        w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
        w.webContents.on('before-input-event', (event, input) => {
          const action = actionForKey(input);
          if (['next', 'prev', 'stop'].includes(action)) {
            event.preventDefault();
            if (action === 'stop') w.close();
            else navigate(action);
          }
        });
        await w.loadURL(
          base +
            '/__pdeck/' +
            kind +
            '/' +
            (kind === 'audience' ? 'viewer.html' : 'index.html')
        );
        // Annotation and display-management controls belong to live presentations.
        await w.webContents.insertCSS(
          '#padbar button:not([data-act="interact"]),button[data-act="swap"],button[data-act="focus"],#singleTools,#singleToolsHotspot,#singleNav,#singleNavHotspot,#singleInk,#singleLaser{display:none!important}'
        );
        broadcast();
        return true;
      }
      if (method === 'getState') return state();
      if (method === 'getLanguage') return settings.get('language') === 'en' ? 'en' : 'zh';
      if (method === 'setLanguage') {
        const value = args[0] === 'en' ? 'en' : 'zh';
        settings.save({ language: value });
        for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('pd:language', value);
        return value;
      }
      if (method === 'ready') {
        broadcast();
        return true;
      }
      if (['next', 'prev', 'goto'].includes(method)) {
        navigate(method, args[0]);
        return true;
      }
      if (method === 'stop') {
        for (const w of previews.values()) w.close();
        return true;
      }
      if (method === 'focus') {
        previews.get('audience')?.focus();
        return true;
      }
      if (method === 'click' || method === 'drag') {
        previews
          .get('audience')
          ?.webContents.send(
            method === 'click' ? 'pd:click' : 'pd:drag',
            args[0]
          );
        return true;
      }
      if (method === 'deckThumbs') return [];
      return false;
    };
    const win = new BrowserWindow({
      width: 1440,
      height: 900,
      minWidth: 1050,
      minHeight: 680,
      title: uiText('HTML 演示编辑器'),
      autoHideMenuBar: true,
      webPreferences: {
        backgroundThrottling: false,
        preload: path.join(__dirname, '../preload/editor.js'),
        contextIsolation: true,
      },
    });
    const editorId = win.webContents.id;
    owners.set(editorId, session);
    win.on('close', (event) => {
      if (!closing && (model.dirty() || pending)) {
        event.preventDefault();
        dialog
          .showMessageBox(win, {
            type: 'question',
            message: uiText('还有未保存的修改'),
            buttons: [uiText('继续编辑'), uiText('放弃修改并关闭')],
            defaultId: 0,
            cancelId: 0,
          })
          .then((r) => {
            if (r.response === 1) {
              closing = true;
              win.close();
            }
          });
      }
    });
    win.on('closed', () => {
      owners.delete(editorId);
      try { if (watcher) watcher.stop(); } catch (e) { }
      for (const w of [...previews.values()]) w.destroy();
      server.stop();
    });
    win.webContents.on('will-navigate', (event) => event.preventDefault());
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    await win.loadURL(base + '/__editor/ui/index.html');
    function notifyEditor(notice) {
      lastNotice = notice;
      if (win && !win.isDestroyed()) win.webContents.send('pd:editor-notice', notice);
    }
    function sendEditorState() {
      if (win && !win.isDestroyed()) win.webContents.send('pd:editor-state', { ...state(), base });
    }
    function reloadFromDisk(reason) {
      model.reloadFromDisk();
      server.deck = model.deck;
      const total = model.deck.slides.length || 1;
      if (index > total) index = total;
      if (index < 1) index = 1;
      const st = model.state(index);
      const maxStep = Number(st.slides[index - 1] && st.slides[index - 1].steps) || 0;
      if (step > maxStep) step = maxStep;
      ended = false;
      pending = false;
      revision++;
      if (reason === 'manual') notifyEditor({ type: 'reloaded', message: '已载入磁盘上的最新版本（草稿修改已丢弃）· ' + new Date().toLocaleTimeString('zh-CN', { hour12: false }), at: Date.now() });
      broadcast();
      sendEditorState();
      return st;
    }
    function onExternalChange() {
      if (closing || !win || win.isDestroyed()) return;
      if (model.dirty() || pending) {
        const changed = model.changedOnDisk();
        if (!changed.length) {
          // only assets (css/js/images/fonts) changed: refresh previews, keep the draft
          revision++;
          broadcast();
          notifyEditor({ type: 'assets', message: '外部资源已更新，预览已刷新（草稿未受影响）· ' + new Date().toLocaleTimeString('zh-CN', { hour12: false }), at: Date.now() });
        } else {
          notifyEditor({ type: 'conflict', message: '检测到磁盘上有新版本，但当前有未保存修改；自动更新已暂停。请先保存后重新打开编辑器，或点“载入磁盘新版”放弃草稿。· ' + new Date().toLocaleTimeString('zh-CN', { hour12: false }), files: changed, at: Date.now() });
        }
        if (watcher) watcher.sync();
        lastNotice && sendEditorState();
        return;
      }
      try {
        model.reloadFromDisk();
        server.deck = model.deck;
        const total = model.deck.slides.length || 1;
        if (index > total) index = total;
        const st = model.state(index);
        const maxStep = Number(st.slides[index - 1] && st.slides[index - 1].steps) || 0;
        if (step > maxStep) step = maxStep;
        ended = false;
        revision++;
        broadcast();
        notifyEditor({ type: 'reloaded', message: '已自动载入外部修改 · ' + new Date().toLocaleTimeString('zh-CN', { hour12: false }), files: model.changedOnDisk(), at: Date.now() });
        sendEditorState();
      } catch (e) {
        if (watcher) watcher.sync();
        notifyEditor({ type: 'error', message: '外部修改暂时无法载入（可能还在写入中）：' + e.message, at: Date.now() });
        sendEditorState();
      }
    }
    if (project) {
      watcher = new SingleFileWatcher(project.file, {
        onChange: () => {
          try { project.syncFromSingle(); }
          catch (err) {
            notifyEditor({ type: 'error', message: '单文件暂时无法解析（可能正在写入）：' + err.message, at: Date.now() });
            throw err; // watcher keeps the old baseline and retries
          }
          onExternalChange();
        },
      });
      watcher.start();
    } else {
      watcher = new DeckWatcher(model.folder, { onChange: onExternalChange });
      watcher.start();
    }
    return true;
  });
  ipcMain.handle('pd:editor', async (e, method, ...args) => {
    const owner = owners.get(e.sender.id);
    if (!owner) throw Error('编辑会话已关闭');
    return owner.call(method, args);
  });
}
module.exports = { registerEditor };
