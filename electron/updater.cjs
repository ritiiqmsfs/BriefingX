// Silent Automatic Updater for BriefingX (electron-updater + GitHub Releases)
// Checks immediately on startup, downloads in background, shows a 5-second restart countdown,
// stores pending changelog metadata, and silently installs + relaunches without user prompts.

const fs = require('node:fs');
const path = require('node:path');
const { app } = require('electron');
const { autoUpdater } = require('electron-updater');

const CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000;
const RESTART_COUNTDOWN_SECONDS = 5;

let currentState = {
  status: 'idle', // 'idle' | 'dev-mode' | 'checking' | 'available' | 'downloading' | 'downloaded' | 'not-available' | 'error'
  currentVersion: app.getVersion(),
  availableVersion: null,
  releaseNotes: '',
  progressPercent: 0,
  bytesPerSecond: 0,
  transferredBytes: 0,
  totalBytes: 0,
  restartCountdownSec: null,
  message: '',
  checkedAt: null,
};

let periodicTimer = null;
let countdownTimer = null;
let silentInstallScheduled = false;
let broadcastFn = () => {};

function getPendingChangelogPath() {
  return path.join(app.getPath('userData'), 'pending-changelog.json');
}

function writePendingChangelog(version, releaseNotes) {
  try {
    const payload = {
      version: version || '',
      previousVersion: app.getVersion(),
      releaseNotes: releaseNotes || '',
      updatedAt: new Date().toISOString(),
    };
    fs.writeFileSync(getPendingChangelogPath(), JSON.stringify(payload, null, 2), 'utf8');
  } catch {
    // Non-fatal
  }
}

function consumePendingChangelog() {
  try {
    const filePath = getPendingChangelogPath();
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf8');
    fs.unlinkSync(filePath);
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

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

function performSilentInstall() {
  if (countdownTimer) {
    clearInterval(countdownTimer);
    countdownTimer = null;
  }
  try {
    // isSilent = true (/S NSIS silent install), isForceRunAfter = true (relaunch immediately)
    autoUpdater.quitAndInstall(true, true);
  } catch (err) {
    silentInstallScheduled = false;
    setState({
      status: 'error',
      restartCountdownSec: null,
      message: `Auto-install failed: ${err?.message || String(err)}`,
    });
  }
}

function initAutoUpdater(sendToRenderer) {
  broadcastFn = typeof sendToRenderer === 'function' ? sendToRenderer : () => {};

  if (!app.isPackaged) {
    setState({
      status: 'dev-mode',
      currentVersion: app.getVersion(),
      message:
        'Development mode. Packaged BriefingX silently checks, downloads, counts down 5s, and restarts automatically.',
    });
    return;
  }

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowPrerelease = false;

  autoUpdater.on('checking-for-update', () => {
    setState({
      status: 'checking',
      restartCountdownSec: null,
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
      restartCountdownSec: null,
      message: `Update v${info?.version || 'new'} detected — downloading automatically...`,
      checkedAt: new Date().toISOString(),
    });
  });

  autoUpdater.on('update-not-available', (info) => {
    setState({
      status: 'not-available',
      availableVersion: info?.version || app.getVersion(),
      progressPercent: 0,
      restartCountdownSec: null,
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
      restartCountdownSec: null,
      message: `Downloading v${currentState.availableVersion || ''} (${pct}%) — will install automatically...`,
    });
  });

  autoUpdater.on('update-downloaded', (info) => {
    const ver = info?.version || currentState.availableVersion || '';
    const notes = normalizeReleaseNotes(info?.releaseNotes) || currentState.releaseNotes;

    // Persist pending changelog so the newly restarted app immediately shows what changed
    writePendingChangelog(ver, notes);

    let remaining = RESTART_COUNTDOWN_SECONDS;
    setState({
      status: 'downloaded',
      availableVersion: ver,
      releaseNotes: notes,
      progressPercent: 100,
      restartCountdownSec: remaining,
      message: `Update v${ver} ready — restarting automatically in ${remaining}s to install...`,
    });

    // 5-second visible countdown before silent install + automatic relaunch
    if (!silentInstallScheduled) {
      silentInstallScheduled = true;
      if (countdownTimer) clearInterval(countdownTimer);
      countdownTimer = setInterval(() => {
        remaining -= 1;
        if (remaining > 0) {
          setState({
            restartCountdownSec: remaining,
            message: `Update v${ver} ready — restarting automatically in ${remaining}s to install...`,
          });
        } else {
          setState({
            restartCountdownSec: 0,
            message: `Installing BriefingX v${ver} and restarting...`,
          });
          performSilentInstall();
        }
      }, 1000);
    }
  });

  autoUpdater.on('error', (err) => {
    setState({
      status: 'error',
      restartCountdownSec: null,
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
  writePendingChangelog(currentState.availableVersion, currentState.releaseNotes);
  performSilentInstall();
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
  consumePendingChangelog,
};
