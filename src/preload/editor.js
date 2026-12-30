'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('editor', {
  call: (method, ...args) => ipcRenderer.invoke('pd:editor', method, ...args),
  onState: (cb) => ipcRenderer.on('pd:editor-state', (_e, s) => cb(s)),
  onNotice: (cb) => ipcRenderer.on('pd:editor-notice', (_e, n) => cb(n)),
  onLanguage: (cb) => ipcRenderer.on('pd:language', (_e, language) => cb(language)),
});
