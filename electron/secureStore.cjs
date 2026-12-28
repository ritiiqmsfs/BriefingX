// OS-Level Encrypted Credential Store for BriefingX
// Uses Electron safeStorage (Windows DPAPI / macOS Keychain / Linux Secret Service)
// Plaintext API keys are NEVER written to localStorage and stay inside the Electron main process.

const fs = require('node:fs');
const path = require('node:path');
const { app, safeStorage } = require('electron');

const ALLOWED_KEYS = new Set([
  'sayIntentionsApiKey',
  'atisRelayApiKey',
  'chartfoxToken',
  'chartfoxClientId',
]);
const MAX_SECRET_LEN = 4096;

function getStorePath() {
  return path.join(app.getPath('userData'), 'secrets.enc.json');
}

function readRawStore() {
  try {
    const filePath = getStorePath();
    if (!fs.existsSync(filePath)) return {};
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeRawStore(data) {
  const filePath = getStorePath();
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
}

function isEncryptionAvailable() {
  try {
    return Boolean(safeStorage && safeStorage.isEncryptionAvailable());
  } catch {
    return false;
  }
}

function setSecret(keyName, plainValue) {
  if (typeof keyName !== 'string' || !ALLOWED_KEYS.has(keyName)) {
    throw new Error('Unsupported secret key name.');
  }
  const cleaned = typeof plainValue === 'string' ? plainValue.trim().slice(0, MAX_SECRET_LEN) : '';
  const store = readRawStore();

  if (!cleaned) {
    delete store[keyName];
    writeRawStore(store);
    return getSecretsStatus();
  }

  if (!isEncryptionAvailable()) {
    throw new Error('OS credential encryption (safeStorage) is unavailable on this system.');
  }

  const encryptedBuf = safeStorage.encryptString(cleaned);
  store[keyName] = {
    v: 1,
    enc: encryptedBuf.toString('base64'),
  };
  writeRawStore(store);
  return getSecretsStatus();
}

function getSecret(keyName) {
  if (typeof keyName !== 'string' || !ALLOWED_KEYS.has(keyName)) return '';
  if (!isEncryptionAvailable()) return '';

  const store = readRawStore();
  const entry = store[keyName];
  if (!entry || typeof entry.enc !== 'string') return '';

  try {
    return safeStorage.decryptString(Buffer.from(entry.enc, 'base64'));
  } catch {
    return '';
  }
}

function getSecretsStatus() {
  const store = readRawStore();
  const encAvail = isEncryptionAvailable();
  return {
    encryptionAvailable: encAvail,
    hasSayIntentionsKey: Boolean(encAvail && store.sayIntentionsApiKey?.enc),
    hasAtisRelayKey: Boolean(encAvail && store.atisRelayApiKey?.enc),
    hasChartfoxToken: Boolean(encAvail && store.chartfoxToken?.enc),
    hasChartfoxClientId: Boolean(encAvail && store.chartfoxClientId?.enc),
  };
}

module.exports = {
  setSecret,
  getSecret,
  getSecretsStatus,
  isEncryptionAvailable,
};
