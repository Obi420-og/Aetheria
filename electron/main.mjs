// Aetheria — Electron desktop shell (Windows / Linux / macOS).
//
// The renderer is the exact same zero-dependency custom-engine game that runs
// in the browser. Electron is only a native window + a local, privileged
// protocol that serves /src and /data from inside the app bundle; there is no
// remote content, no Node integration in the renderer, and no game engine or
// UI framework beyond the platform APIs.

import { app, BrowserWindow, Menu, ipcMain, protocol } from 'electron';
import { fileURLToPath } from 'node:url';
import { dirname, extname, resolve, sep } from 'node:path';
import { readFile } from 'node:fs/promises';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DEV_ROOT = resolve(__dirname, '..');
app.setName('Aetheria');

// The game is served from a private, secure scheme: aetheria://game/src/index.html
const SCHEME = 'aetheria';
protocol.registerSchemesAsPrivileged([
  {
    scheme: SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
  },
]);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
};

function appRoot() {
  return app.isPackaged ? app.getAppPath() : DEV_ROOT;
}

function registerProtocol() {
  const root = appRoot();
  protocol.handle(SCHEME, async (request) => {
    try {
      const url = new URL(request.url);
      let pathname = decodeURIComponent(url.pathname || '/');
      if (pathname === '/' || pathname === '') pathname = '/src/index.html';
      if (!pathname.startsWith('/src/') && !pathname.startsWith('/data/')) {
        return new Response('not found', { status: 404 });
      }
      const target = resolve(root, `.${pathname}`);
      if (target !== root && !target.startsWith(root + sep)) {
        return new Response('forbidden', { status: 403 });
      }
      const data = await readFile(target);
      return new Response(data, {
        status: 200,
        headers: {
          'content-type': MIME[extname(target)] || 'application/octet-stream',
          'cache-control': 'no-store',
        },
      });
    } catch {
      return new Response('not found', { status: 404 });
    }
  });
}

let mainWindow = null;

function createWindow() {
  const windowOptions = {
    width: 1280,
    height: 720,
    minWidth: 960,
    minHeight: 540,
    backgroundColor: '#04050d',
    title: 'Aetheria — Escape the Rift',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: resolve(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
    },
  };
  // Linux window managers use the window icon; on macOS/Windows the packaged
  // app icon is supplied by the OS bundle/installer.
  if (process.platform === 'linux') windowOptions.icon = resolve(appRoot(), 'build', 'icon.png');
  mainWindow = new BrowserWindow(windowOptions);

  mainWindow.once('ready-to-show', () => mainWindow?.show());
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // Keep the shell local: block navigation and new windows.
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(`${SCHEME}://game/`)) event.preventDefault();
  });

  mainWindow.loadURL(`${SCHEME}://game/src/index.html`);
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    registerProtocol();
    ipcMain.on('aetheria:quit', () => app.quit());
    if (process.platform !== 'darwin') Menu.setApplicationMenu(null);
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
