// Silent Automatic Updater for BriefingX (electron-updater + GitHub Releases)
// Checks immediately on startup, downloads in background, and silently installs + relaunches without user prompts.

const { app } = require('electron');
const { autoUpdater } = require('electron-updater');

const CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000;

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
let silentInstallScheduled = false;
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
      message: 'Development mode. Packaged BriefingX silently checks, downloads & installs updates on startup.',
    });
    return;
  }

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowPrerelease = false;

  autoUpdater.on('checking-for-update', () => {
    setState({
      status: 'checking',
      message: 'Checking for updates...',
      checkedAt: new Date().toISOString(),
    });
  });

  autoUpdater.on('update-available', (info) => {
    setState({
      status: 'available',
      availableVersion: info?.version || null,
      releaseNotes: normalizeReleaseNotes(info?.releaseNotes),
      progressPercent: 0,
      message: `Update v${info?.version || 'new'} detected — downloading automatically...`,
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
    const pct = Math.round(progress?.percent || 0);
    setState({
      status: 'downloading',
      progressPercent: pct,
      bytesPerSecond: Math.round(progress?.bytesPerSecond || 0),
      transferredBytes: Math.round(progress?.transferred || 0),
      totalBytes: Math.round(progress?.total || 0),
      message: `Downloading v${currentState.availableVersion || ''} (${pct}%) — will install silently...`,
    });
  });

  autoUpdater.on('update-downloaded', (info) => {
    const ver = info?.version || currentState.availableVersion || '';
    setState({
      status: 'downloaded',
      availableVersion: ver,
      releaseNotes: normalizeReleaseNotes(info?.releaseNotes) || currentState.releaseNotes,
      progressPercent: 100,
      message: `Update v${ver} ready — installing silently and restarting BriefingX...`,
    });

    // Silent zero-click installation + automatic relaunch
    if (!silentInstallScheduled) {
      silentInstallScheduled = true;
      setTimeout(() => {
        try {
          // isSilent = true (/S NSIS silent install), isForceRunAfter = true (relaunch immediately)
          autoUpdater.quitAndInstall(true, true);
        } catch (err) {
          silentInstallScheduled = false;
          setState({
            status: 'error',
            message: `Auto-install failed: ${err?.message || String(err)}`,
          });
        }
      }, 1500);
    }
  });

  autoUpdater.on('error', (err) => {
    setState({
      status: 'error',
      message: `Update check error: ${err?.message || String(err)}`,
      checkedAt: new Date().toISOString(),
    });
  });

  // Check immediately upon launch (zero delay)
  checkForUpdates().catch(() => {});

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
      message: 'Development mode: install packaged BriefingX Setup to run silent auto-updates.',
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
  autoUpdater.quitAndInstall(true, true);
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
