const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('liveDesktop', {
  platform: process.platform,
  compact: () => ipcRenderer.invoke('live:compact'),
  run: (type, payload) => ipcRenderer.invoke('live:command', type, payload),
  onEvent: (callback) => ipcRenderer.on('live:event', (_event, value) => callback(value)),
});
