'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const invoke = (ch, ...args) => ipcRenderer.invoke(ch, ...args);

contextBridge.exposeInMainWorld('pd', {
  getState: () => invoke('pd:getState'),
  openPath: (p) => invoke('pd:openPath', p),
  preparePath: (p) => invoke('pd:preparePath', p),
  pasteFiles: () => invoke('pd:pasteFiles'),
  pathForFile: (file) => {
    try {
      const p1 = webUtils.getPathForFile(file);
      if (p1) return p1;
    } catch (e) { }
    try { if (file && typeof file.path === 'string' && file.path) return file.path; } catch (e) { }
    try { if (file && typeof file.webkitRelativePath === 'string' && file.webkitRelativePath) return file.webkitRelativePath; } catch (e) { }
    return '';
  },
  logDrop: (m) => invoke('pd:logDrop', String(m)),
  refreshDisplays: () => invoke('pd:refreshDisplays'),
  tryExtend: () => invoke('pd:tryExtend'),
  setSettings: (patch) => invoke('pd:setSettings', patch),
  getLanguage: () => invoke('pd:getLanguage'),
  setLanguage: (language) => invoke('pd:setLanguage', language),
  onLanguage: (cb) => ipcRenderer.on('pd:language', (_e, language) => cb(language)),
  choosePpt: () => invoke('pd:choosePpt'),
  chooseDeck: () => invoke('pd:chooseDeck'),
  chooseSingle: () => invoke('pd:chooseSingle'),
  openPpt: (file) => invoke('pd:openPpt', file),
  openDeck: (folder) => invoke('pd:openDeck', folder),
  editDeck: (folder) => invoke('pd:editDeck', folder),
  choosePdf: () => invoke('pd:choosePdf'),
  openPdf: (file) => invoke('pd:openPdf', file),
  exportPdf: (file) => invoke('pd:exportPdf', file),
  stop: () => invoke('pd:stop'),
  next: () => invoke('pd:next'),
  prev: () => invoke('pd:prev'),
  pptNext: () => invoke('pd:pptNext'),
  pptPrev: () => invoke('pd:pptPrev'),
  pptGoto: (i) => invoke('pd:pptGoto', i),
  htmlNext: () => invoke('pd:htmlNext'),
  htmlPrev: () => invoke('pd:htmlPrev'),
  htmlGoto: (i) => invoke('pd:htmlGoto', i),
  thumb: (i) => invoke('pd:thumb', i),
  deckThumbs: () => invoke('pd:deckThumbs'),
  onDeckThumbs: (cb) => ipcRenderer.on('pd:deckThumbs', (_e, d) => cb(d)),
  swapScreens: () => invoke('pd:swapScreens'),
  attachPpt: (file) => invoke('pd:attachPpt', file),
  pslist: () => invoke('pd:pslist'),
  engines: () => invoke('pd:engines'),
  topologyReport: () => invoke('pd:topologyReport'),
  diagnostics: () => invoke('pd:diagnostics'),
  dismissPptIssue: () => invoke('pd:dismissPptIssue'),
  overlay: (mode) => invoke('pd:overlay', mode),
  openPresenter: () => invoke('pd:openPresenter'),
  closePresenter: () => invoke('pd:closePresenter'),
  focusAudience: () => invoke('pd:focusAudience'),
  audienceReady: () => invoke('pd:audienceReady'),
  presenterReady: () => invoke('pd:presenterReady'),
  onState: (cb) => ipcRenderer.on('pd:state', (_e, s) => cb(s)),
  onFrame: (cb) => ipcRenderer.on('pd:frame', (_e, f) => cb(f)),
  onSlide: (cb) => ipcRenderer.on('pd:slide', (_e, s) => cb(s)),
  onOverlay: (cb) => ipcRenderer.on('pd:overlay', (_e, c) => cb(c)),
  ink: (m) => ipcRenderer.send('pd:ink', m),
  pageClick: (p) => ipcRenderer.send('pd:pageClick', p),
  pageDrag: (p) => ipcRenderer.send('pd:pageDrag', p),
  onClick: (cb) => ipcRenderer.on('pd:click', (_e, p) => cb(p)),
  onDrag: (cb) => ipcRenderer.on('pd:drag', (_e, p) => cb(p)),
  onInk: (cb) => ipcRenderer.on('pd:ink', (_e, m) => cb(m)),
});
