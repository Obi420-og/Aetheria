// Aetheria — minimal context-isolated preload bridge.
// Exposes only a quit request, used by the main-menu QUIT button. Everything
// else (save data, audio, rendering) stays in the sandboxed renderer.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('aetheria', {
  quit: () => ipcRenderer.send('aetheria:quit'),
  platform: process.platform,
  desktop: true,
});
