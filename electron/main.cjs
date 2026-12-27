const path = require('node:path');
const { app, BrowserWindow, clipboard, ipcMain, session, shell } = require('electron');
const { fetchSimbrief, fetchWeatherAtis } = require('./aviationProxy.cjs');
const { getSecret, getSecretsStatus, setSecret } = require('./secureStore.cjs');
const { getSimBridgeStatus, probeXPlaneBeacon } = require('./simBridge.cjs');
const {
  initAutoUpdater,
  checkForUpdates,
  quitAndInstallUpdate,
  getUpdaterState,
  consumePendingChangelog,
} = require('./updater.cjs');

const isDev = !app.isPackaged;
let mainWindow = null;

// Strict allowlist for external browser links (prevents file://, smb://, ms-msdt:, RCE schemes)
const ALLOWED_EXTERNAL_HOSTS = new Set([
  'github.com',
  'www.simbrief.com',
  'dispatch.simbrief.com',
  'portal.sayintentions.ai',
  'www.vatsim.net',
  'www.ivao.aero',
]);

function isAllowedExternalUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    return ALLOWED_EXTERNAL_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

// Verify every IPC request originates strictly from our own trusted app window
function assertTrustedSender(event) {
  const frameUrl = event?.senderFrame?.url || '';
  if (!frameUrl) {
    throw new Error('Blocked untrusted IPC caller.');
  }
  if (isDev) {
    if (frameUrl.startsWith('http://localhost:5173/') || frameUrl.startsWith('http://127.0.0.1:5173/')) {
      return;
    }
    throw new Error('Blocked IPC caller outside dev server.');
  }
  if (!frameUrl.startsWith('file://')) {
    throw new Error('Blocked IPC caller from non-local origin.');
  }
}

function buildCspHeader() {
  if (isDev) {
    return [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' data: blob: https://server.arcgisonline.com https://cdn.jsdelivr.net",
      "connect-src 'self' ws://localhost:5173 ws://127.0.0.1:5173 http://localhost:5173 http://127.0.0.1:5173",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join('; ');
  }

  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data: blob: https://server.arcgisonline.com https://cdn.jsdelivr.net",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

function sendUpdaterEvent(state) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('briefingx:updaterEvent', state);
  }
}

function configureSessionSecurity() {
  const ses = session.defaultSession;

  // Deny all Chromium OS permission requests (camera, microphone, geolocation, USB, etc.)
  ses.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(false);
  });
  ses.setPermissionCheckHandler(() => false);

  // Inject strict Content Security Policy on app responses
  const csp = buildCspHeader();
  ses.webRequest.onHeadersReceived((details, callback) => {
    const isAppOrigin =
      details.url.startsWith('file://') ||
      (isDev &&
        (details.url.startsWith('http://localhost:5173') ||
          details.url.startsWith('http://127.0.0.1:5173')));

    if (!isAppOrigin) {
      callback({ responseHeaders: details.responseHeaders });
      return;
    }

    const headers = { ...(details.responseHeaders || {}) };
    headers['Content-Security-Policy'] = [csp];
    headers['X-Content-Type-Options'] = ['nosniff'];
    callback({ responseHeaders: headers });
  });
}

const ALLOWED_UI_SCALES = new Set(['auto', '0.85', '0.95', '1', '1.1', '1.25', '1.4']);
let currentUiScaleMode = 'auto';
let resizeZoomTimer = null;

function computeAutoZoomFactor(win) {
  if (!win || win.isDestroyed()) return 1;
  const [w, h] = win.getContentSize();
  if (!w || !h) return 1;
  // Comfortable baseline EFB canvas: 1440 x 860
  const dimScale = Math.min(w / 1440, h / 860);
  let factor;
  if (dimScale >= 1) {
    // Smoothly scale up on 1080p (~1.14x), 1440p (~1.38x), and 4K (~1.65x) without crowding
    factor = 1 + (dimScale - 1) * 0.62;
    factor = Math.min(1.65, Math.max(1.0, factor));
  } else {
    // Gently compact on smaller/split-screen windows while keeping text readable
    factor = 1 - (1 - dimScale) * 0.45;
    factor = Math.max(0.85, Math.min(1.0, factor));
  }
  return Math.round(factor * 100) / 100;
}

function sendScaleEvent(win, factor) {
  if (win && !win.isDestroyed()) {
    win.webContents.send('briefingx:uiScaleChanged', {
      mode: currentUiScaleMode,
      factor,
    });
  }
}

function applyWindowZoom(win) {
  if (!win || win.isDestroyed()) return 1;
  let factor = 1;
  if (currentUiScaleMode === 'auto') {
    factor = computeAutoZoomFactor(win);
  } else {
    const parsed = Number(currentUiScaleMode);
    factor = Number.isFinite(parsed) ? Math.min(1.65, Math.max(0.8, parsed)) : 1;
  }
  win.webContents.setZoomFactor(factor);
  sendScaleEvent(win, factor);
  return factor;
}

function scheduleWindowZoom(win, delayMs = 50) {
  if (resizeZoomTimer) clearTimeout(resizeZoomTimer);
  resizeZoomTimer = setTimeout(() => {
    resizeZoomTimer = null;
    applyWindowZoom(win);
  }, delayMs);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1380,
    height: 900,
    minWidth: 860,
    minHeight: 600,
    title: `BriefingX v${app.getVersion()} — Flight Deck EFB Briefing Suite`,
    icon: path.join(__dirname, '../build/icon.png'),
    backgroundColor: '#0c1118',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
      navigateOnDragDrop: false,
    },
  });

  // Only allow safe HTTPS links to allowlisted aviation domains
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedExternalUrl(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  // Prevent navigation to external/untrusted websites inside the Electron app window
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    const allowedDev =
      isDev &&
      (targetUrl.startsWith('http://localhost:5173') ||
        targetUrl.startsWith('http://127.0.0.1:5173'));
    if (!allowedDev) {
      event.preventDefault();
    }
  });

  // Block <webview> tag creation
  mainWindow.webContents.on('will-attach-webview', (event) => {
    event.preventDefault();
  });

  if (isDev) {
    const devUrl = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173';
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.webContents.on('did-finish-load', () => {
    mainWindow.webContents.setVisualZoomLevelLimits(1, 1);
    applyWindowZoom(mainWindow);
    sendUpdaterEvent(getUpdaterState());
  });

  mainWindow.on('resize', () => {
    if (currentUiScaleMode === 'auto') {
      scheduleWindowZoom(mainWindow, 50);
    }
  });

  for (const evt of ['maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen']) {
    mainWindow.on(evt, () => {
      if (currentUiScaleMode === 'auto') {
        scheduleWindowZoom(mainWindow, 35);
      }
    });
  }

  mainWindow.on('closed', () => {
    if (resizeZoomTimer) {
      clearTimeout(resizeZoomTimer);
      resizeZoomTimer = null;
    }
    mainWindow = null;
  });
}

// Register hardened IPC handlers (all sender-verified & argument-validated)
ipcMain.handle('briefingx:setUiScale', async (event, mode) => {
  assertTrustedSender(event);
  const safeMode = typeof mode === 'string' && ALLOWED_UI_SCALES.has(mode) ? mode : 'auto';
  currentUiScaleMode = safeMode;
  const factor = applyWindowZoom(mainWindow);
  return { mode: safeMode, factor };
});

ipcMain.handle('briefingx:fetchSimbrief', async (event, params) => {
  assertTrustedSender(event);
  return fetchSimbrief(params || {});
});

ipcMain.handle('briefingx:fetchWeatherAtis', async (event, params) => {
  assertTrustedSender(event);
  const safeParams = params && typeof params === 'object' ? params : {};
  // Inject OS-encrypted secrets directly inside main process (keys never leave Electron main process)
  const sayIntentionsKey = getSecret('sayIntentionsApiKey') || safeParams.sayIntentionsKey || '';
  const atisRelayKey = getSecret('atisRelayApiKey') || safeParams.atisRelayKey || '';
  return fetchWeatherAtis({
    icao: safeParams.icao,
    source: safeParams.source,
    sayIntentionsKey,
    atisRelayKey,
  });
});

ipcMain.handle('briefingx:getSecretsStatus', async (event) => {
  assertTrustedSender(event);
  return getSecretsStatus();
});

ipcMain.handle('briefingx:setSecret', async (event, payload) => {
  assertTrustedSender(event);
  const safe = payload && typeof payload === 'object' ? payload : {};
  return setSecret(safe.keyName, safe.value);
});

ipcMain.handle('briefingx:getSimBridgeStatus', async (event) => {
  assertTrustedSender(event);
  return getSimBridgeStatus();
});

ipcMain.handle('briefingx:probeXPlane', async (event) => {
  assertTrustedSender(event);
  return probeXPlaneBeacon();
});

// Auto-Updater & Changelog IPC handlers
ipcMain.handle('briefingx:getUpdaterState', async (event) => {
  assertTrustedSender(event);
  return getUpdaterState();
});

ipcMain.handle('briefingx:checkForUpdates', async (event) => {
  assertTrustedSender(event);
  return checkForUpdates();
});

ipcMain.handle('briefingx:quitAndInstallUpdate', async (event) => {
  assertTrustedSender(event);
  return quitAndInstallUpdate();
});

ipcMain.handle('briefingx:consumePendingChangelog', async (event) => {
  assertTrustedSender(event);
  return consumePendingChangelog();
});

ipcMain.handle('briefingx:copyToClipboard', async (event, text) => {
  assertTrustedSender(event);
  if (typeof text !== 'string' || text.length === 0 || text.length > 32768) {
    return false;
  }
  clipboard.writeText(text);
  return true;
});

app.whenReady().then(() => {
  configureSessionSecurity();
  createWindow();
  initAutoUpdater(sendUpdaterEvent);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
