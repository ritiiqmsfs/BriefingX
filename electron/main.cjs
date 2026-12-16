const path = require('node:path');
const { app, BrowserWindow, ipcMain, shell } = require('electron');
const {
  fetchSimbrief,
  fetchWeatherAtis,
  synthesizeOpenAITts,
  synthesizeElevenLabsTts,
} = require('./aviationProxy.cjs');
const { getSimBridgeStatus, probeXPlaneBeacon } = require('./simBridge.cjs');
const {
  initAutoUpdater,
  checkForUpdates,
  quitAndInstallUpdate,
  getUpdaterState,
} = require('./updater.cjs');

const isDev = !app.isPackaged;
let mainWindow = null;

function sendUpdaterEvent(state) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('briefingx:updaterEvent', state);
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1460,
    height: 940,
    minWidth: 1100,
    minHeight: 720,
    title: `BriefingX v${app.getVersion()} — Flight Deck EFB Briefing Suite`,
    backgroundColor: '#0b0f14',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  if (isDev) {
    const devUrl = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173';
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.webContents.on('did-finish-load', () => {
    sendUpdaterEvent(getUpdaterState());
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// Register IPC handlers
ipcMain.handle('briefingx:fetchSimbrief', async (_event, params) => fetchSimbrief(params));
ipcMain.handle('briefingx:fetchWeatherAtis', async (_event, params) => fetchWeatherAtis(params));
ipcMain.handle('briefingx:synthesizeOpenAITts', async (_event, params) => synthesizeOpenAITts(params));
ipcMain.handle('briefingx:synthesizeElevenLabsTts', async (_event, params) => synthesizeElevenLabsTts(params));
ipcMain.handle('briefingx:getSimBridgeStatus', async () => getSimBridgeStatus());
ipcMain.handle('briefingx:probeXPlane', async () => probeXPlaneBeacon());

// Auto-Updater IPC handlers
ipcMain.handle('briefingx:getUpdaterState', async () => getUpdaterState());
ipcMain.handle('briefingx:checkForUpdates', async () => checkForUpdates());
ipcMain.handle('briefingx:quitAndInstallUpdate', async () => quitAndInstallUpdate());

app.whenReady().then(() => {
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
