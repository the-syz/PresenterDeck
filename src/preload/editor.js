'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('editor', {
  call: (method, ...args) => ipcRenderer.invoke('pd:editor', method, ...args),
});
