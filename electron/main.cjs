const crypto = require('node:crypto');
const http = require('node:http');
const path = require('node:path');
const { app, BrowserWindow, clipboard, ipcMain, session, shell } = require('electron');
const { fetchSimbrief, fetchWeatherAtis } = require('./aviationProxy.cjs');
const { fetchAirportCharts, fetchChartDocument } = require('./chartsBridge.cjs');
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
let chartfoxWindow = null;

// Strict allowlist for external browser links (prevents file://, smb://, ms-msdt:, RCE schemes)
const ALLOWED_EXTERNAL_HOSTS = new Set([
  'github.com',
  'www.simbrief.com',
  'dispatch.simbrief.com',
  'portal.sayintentions.ai',
  'www.vatsim.net',
  'www.ivao.aero',
  'chartfox.org',
  'planner.flightsimulator.com',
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
      "worker-src 'self' blob:",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' data: blob: https://server.arcgisonline.com https://cdn.jsdelivr.net",
      "connect-src 'self' blob: data: ws://localhost:5173 ws://127.0.0.1:5173 http://localhost:5173 http://127.0.0.1:5173",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join('; ');
  }

  return [
    "default-src 'self'",
    "script-src 'self'",
    "worker-src 'self' blob:",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data: blob: https://server.arcgisonline.com https://cdn.jsdelivr.net",
    "connect-src 'self' blob: data:",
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

ipcMain.handle('briefingx:fetchAirportCharts', async (event, params) => {
  assertTrustedSender(event);
  const safeParams = params && typeof params === 'object' ? params : {};
  const chartfoxToken = getSecret('chartfoxToken') || safeParams.chartfoxToken || '';
  return fetchAirportCharts({
    icao: safeParams.icao,
    chartfoxToken,
  });
});

ipcMain.handle('briefingx:fetchChartDocument', async (event, params) => {
  assertTrustedSender(event);
  const safeParams = params && typeof params === 'object' ? params : {};
  const chartfoxToken = getSecret('chartfoxToken') || safeParams.chartfoxToken || '';
  return fetchChartDocument({
    url: safeParams.url,
    chartfoxToken,
  });
});

ipcMain.handle('briefingx:openChartfoxWindow', async (event, icao) => {
  assertTrustedSender(event);
  const cleanIcao = typeof icao === 'string' ? icao.trim().toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
  const targetUrl = /^[A-Z0-9]{4}$/.test(cleanIcao)
    ? `https://chartfox.org/${cleanIcao}`
    : 'https://chartfox.org/';

  if (chartfoxWindow && !chartfoxWindow.isDestroyed()) {
    chartfoxWindow.loadURL(targetUrl);
    chartfoxWindow.focus();
    return { opened: true, url: targetUrl };
  }

  chartfoxWindow = new BrowserWindow({
    width: 1180,
    height: 840,
    minWidth: 760,
    minHeight: 560,
    title: `ChartFox — ${cleanIcao || 'Aviation Charts'} (BriefingX Companion)`,
    icon: path.join(__dirname, '../build/icon.png'),
    backgroundColor: '#0c1118',
    autoHideMenuBar: true,
    webPreferences: {
      partition: 'persist:chartfox',
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
    },
  });

  chartfoxWindow.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url);
      if (parsed.protocol === 'https:') {
        shell.openExternal(url);
      }
    } catch {
      // Ignore invalid URLs
    }
    return { action: 'deny' };
  });

  chartfoxWindow.on('closed', () => {
    chartfoxWindow = null;
  });

  await chartfoxWindow.loadURL(targetUrl);
  return { opened: true, url: targetUrl };
});

ipcMain.handle('briefingx:startChartfoxOAuth', async (event, clientIdArg) => {
  assertTrustedSender(event);
  const clientId =
    (typeof clientIdArg === 'string' && clientIdArg.trim()) || getSecret('chartfoxClientId') || '';
  if (!clientId) {
    throw new Error('Please save your ChartFox OAuth Client ID first.');
  }

  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
  const state = crypto.randomBytes(16).toString('hex');

  return new Promise((resolve, reject) => {
    let settled = false;
    const server = http.createServer(async (req, res) => {
      try {
        const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
        if (reqUrl.pathname !== '/callback') {
          res.statusCode = 404;
          res.end('Not found');
          return;
        }
        const errParam = reqUrl.searchParams.get('error');
        const code = reqUrl.searchParams.get('code');
        const returnedState = reqUrl.searchParams.get('state');
        if (errParam || !code || returnedState !== state) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.end('<h3>ChartFox sign-in cancelled or invalid state. You may close this tab.</h3>');
          if (!settled) {
            settled = true;
            server.close();
            reject(new Error(errParam || 'ChartFox OAuth authorization was cancelled.'));
          }
          return;
        }

        const port = server.address().port;
        const redirectUri = `http://127.0.0.1:${port}/callback`;
        const tokenRes = await fetch('https://chartfox.org/oauth/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
          body: new URLSearchParams({
            grant_type: 'authorization_code',
            client_id: clientId,
            redirect_uri: redirectUri,
            code_verifier: codeVerifier,
            code,
          }),
        });
        const tokenData = await tokenRes.json().catch(() => ({}));
        if (!tokenRes.ok || !tokenData.access_token) {
          throw new Error(tokenData.error_description || tokenData.message || 'Token exchange failed.');
        }

        setSecret('chartfoxClientId', clientId);
        const status = setSecret('chartfoxToken', String(tokenData.access_token));
        res.statusCode = 200;
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.end('<h3>ChartFox connected to BriefingX! You may close this tab and return to the app.</h3>');

        if (!settled) {
          settled = true;
          server.close();
          resolve(status);
        }
      } catch (err) {
        res.statusCode = 500;
        res.end('ChartFox OAuth exchange failed.');
        if (!settled) {
          settled = true;
          server.close();
          reject(err);
        }
      }
    });

    const timeout = setTimeout(() => {
      if (!settled) {
        settled = true;
        server.close();
        reject(new Error('ChartFox OAuth sign-in timed out after 3 minutes.'));
      }
    }, 180000);

    server.on('close', () => clearTimeout(timeout));
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      const redirectUri = `http://127.0.0.1:${port}/callback`;
      const authUrl = new URL('https://chartfox.org/oauth/authorize');
      authUrl.searchParams.set('client_id', clientId);
      authUrl.searchParams.set('redirect_uri', redirectUri);
      authUrl.searchParams.set('response_type', 'code');
      authUrl.searchParams.set('scope', '');
      authUrl.searchParams.set('state', state);
      authUrl.searchParams.set('code_challenge', codeChallenge);
      authUrl.searchParams.set('code_challenge_method', 'S256');
      shell.openExternal(authUrl.toString());
    });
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
