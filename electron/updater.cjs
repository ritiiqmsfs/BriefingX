// Auto-Updater Manager for BriefingX (powered by electron-updater + GitHub Releases)
// Automatically checks on startup, every 4 hours, and on-demand from the UI.

const { app } = require('electron');
const { autoUpdater } = require('electron-updater');

const CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000; // Check every 4 hours

let currentState = {
  status: 'idle', // 'idle' | 'dev-mode' | 'checking' | 'available' | 'downloading' | 'downloaded' | 'not-available' | 'error'
  currentVersion: app.getVersion(),
  availableVersion: null,
  releaseNotes: '',
  progressPercent: 0,
  bytesPerSecond: 0,
  transferredBytes: 0,
  totalBytes: 0,
  message: '',
  checkedAt: null,
};

let periodicTimer = null;
let broadcastFn = () => {};

function setState(patch) {
  currentState = { ...currentState, ...patch };
  broadcastFn(currentState);
}

function normalizeReleaseNotes(notes) {
  if (!notes) return '';
  if (typeof notes === 'string') return notes.replace(/<[^>]+>/g, '').trim();
  if (Array.isArray(notes)) {
    return notes
      .map((n) => (typeof n === 'string' ? n : n.note || ''))
      .join('\n')
      .replace(/<[^>]+>/g, '')
      .trim();
  }
  return '';
}

function initAutoUpdater(sendToRenderer) {
  broadcastFn = typeof sendToRenderer === 'function' ? sendToRenderer : () => {};

  if (!app.isPackaged) {
    setState({
      status: 'dev-mode',
      currentVersion: app.getVersion(),
      message: 'Running in development mode. Auto-updates run automatically in the installed BriefingX desktop app.',
    });
    return;
  }

  // Configure automatic background download and seamless install on quit
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowPrerelease = false;

  autoUpdater.on('checking-for-update', () => {
    setState({
      status: 'checking',
      message: 'Checking GitHub Releases for a newer BriefingX build...',
      checkedAt: new Date().toISOString(),
    });
  });

  autoUpdater.on('update-available', (info) => {
    setState({
      status: 'available',
      availableVersion: info?.version || null,
      releaseNotes: normalizeReleaseNotes(info?.releaseNotes),
      progressPercent: 0,
      message: `Version v${info?.version || 'new'} found — downloading update in background...`,
      checkedAt: new Date().toISOString(),
    });
  });

  autoUpdater.on('update-not-available', (info) => {
    setState({
      status: 'not-available',
      availableVersion: info?.version || app.getVersion(),
      progressPercent: 0,
      message: `BriefingX v${app.getVersion()} is up to date.`,
      checkedAt: new Date().toISOString(),
    });
  });

  autoUpdater.on('download-progress', (progress) => {
    setState({
      status: 'downloading',
      progressPercent: Math.round(progress?.percent || 0),
      bytesPerSecond: Math.round(progress?.bytesPerSecond || 0),
      transferredBytes: Math.round(progress?.transferred || 0),
      totalBytes: Math.round(progress?.total || 0),
      message: `Downloading BriefingX v${currentState.availableVersion || ''} (${Math.round(
        progress?.percent || 0
      )}%)...`,
    });
  });

  autoUpdater.on('update-downloaded', (info) => {
    setState({
      status: 'downloaded',
      availableVersion: info?.version || currentState.availableVersion,
      releaseNotes: normalizeReleaseNotes(info?.releaseNotes) || currentState.releaseNotes,
      progressPercent: 100,
      message: `BriefingX v${info?.version || ''} is ready to install. Restart now or it will install automatically when you close the app.`,
    });
  });

  autoUpdater.on('error', (err) => {
    setState({
      status: 'error',
      message: `Update check failed: ${err?.message || String(err)}`,
      checkedAt: new Date().toISOString(),
    });
  });

  // Check shortly after launch, then every 4 hours while open
  setTimeout(() => {
    checkForUpdates().catch(() => {});
  }, 5000);

  if (periodicTimer) clearInterval(periodicTimer);
  periodicTimer = setInterval(() => {
    checkForUpdates().catch(() => {});
  }, CHECK_INTERVAL_MS);
}

async function checkForUpdates() {
  if (!app.isPackaged) {
    setState({
      status: 'dev-mode',
      currentVersion: app.getVersion(),
      message: 'Development mode: install the packaged BriefingX Setup installer to test live auto-updates.',
      checkedAt: new Date().toISOString(),
    });
    return currentState;
  }

  try {
    await autoUpdater.checkForUpdates();
    return currentState;
  } catch (err) {
    setState({
      status: 'error',
      message: `Update check failed: ${err?.message || String(err)}`,
      checkedAt: new Date().toISOString(),
    });
    return currentState;
  }
}

function quitAndInstallUpdate() {
  if (!app.isPackaged) return false;
  autoUpdater.quitAndInstall(false, true);
  return true;
}

function getUpdaterState() {
  return currentState;
}

module.exports = {
  initAutoUpdater,
  checkForUpdates,
  quitAndInstallUpdate,
  getUpdaterState,
};
