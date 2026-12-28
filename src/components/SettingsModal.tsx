import { useEffect, useState } from 'react';
import {
  BookOpen,
  Download,
  ExternalLink,
  FileText,
  Lock,
  Map,
  Moon,
  RefreshCw,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { APP_VERSION } from '../data/changelog';
import type { SecretKeyName } from '../engine/apiClient';
import { startChartfoxOAuth } from '../engine/apiClient';
import type { AppSettings, SecretsStatus, UiScaleMode, UpdaterState } from '../types/aviation';

const UI_SCALE_OPTIONS: { value: UiScaleMode; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: '0.85', label: '85%' },
  { value: '0.95', label: '95%' },
  { value: '1', label: '100%' },
  { value: '1.1', label: '110%' },
  { value: '1.25', label: '125%' },
  { value: '1.4', label: '140%' },
];

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  settings: AppSettings;
  activeScaleFactor: number;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  secretsStatus: SecretsStatus | null;
  onSaveSecret: (keyName: SecretKeyName, value: string) => Promise<void>;
  onSecretsStatusUpdated?: (next: SecretsStatus) => void;
  updaterState: UpdaterState | null;
  onCheckUpdates: () => void;
  onInstallUpdate: () => void;
  onOpenChangelog: () => void;
  onStartTutorial: () => void;
}

export function SettingsModal({
  open,
  onClose,
  settings,
  activeScaleFactor,
  onUpdateSettings,
  secretsStatus,
  onSaveSecret,
  onSecretsStatusUpdated,
  updaterState,
  onCheckUpdates,
  onInstallUpdate,
  onOpenChangelog,
  onStartTutorial,
}: SettingsModalProps) {
  const [siDraft, setSiDraft] = useState('');
  const [relayDraft, setRelayDraft] = useState('');
  const [cfTokenDraft, setCfTokenDraft] = useState('');
  const [cfClientIdDraft, setCfClientIdDraft] = useState('');
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [oauthBusy, setOauthBusy] = useState(false);
  const [oauthMessage, setOauthMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const usingVault = Boolean(secretsStatus?.encryptionAvailable);

  const handleSave = async (keyName: SecretKeyName, val: string) => {
    setSavingKey(keyName);
    setOauthMessage(null);
    try {
      await onSaveSecret(keyName, val);
      if (keyName === 'sayIntentionsApiKey') setSiDraft('');
      else if (keyName === 'atisRelayApiKey') setRelayDraft('');
      else if (keyName === 'chartfoxToken') setCfTokenDraft('');
      else if (keyName === 'chartfoxClientId') setCfClientIdDraft('');
    } finally {
      setSavingKey(null);
    }
  };

  const handleChartfoxOAuth = async () => {
    setOauthBusy(true);
    setOauthMessage(null);
    try {
      const nextStatus = await startChartfoxOAuth(cfClientIdDraft.trim() || undefined);
      if (nextStatus && onSecretsStatusUpdated) {
        onSecretsStatusUpdated(nextStatus);
      }
      setCfClientIdDraft('');
      setOauthMessage('ChartFox connected via VATSIM OAuth2!');
    } catch (err) {
      setOauthMessage(err instanceof Error ? err.message : 'ChartFox OAuth2 sign-in failed.');
    } finally {
      setOauthBusy(false);
    }
  };

  return (
    <div
      className="modal-scrim"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="BriefingX Settings"
    >
      <div className="modal-window" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <h2 className="panel-bar-title" style={{ fontSize: 15 }}>
              Settings, Credentials & Updates
            </h2>
            <div style={{ fontSize: 13, color: 'var(--text-2)', marginTop: 3 }}>
              {usingVault
                ? 'API keys are encrypted with Windows DPAPI / OS Credential Vault'
                : 'Stored locally on your machine — never shared with third parties'}
            </div>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          {/* Theme & Simulator */}
          <div className="split-2">
            <div className="field">
              <span className="field-label">Theme</span>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <button
                  type="button"
                  className={`btn btn-sm ${settings.theme === 'dark' ? 'btn-accent' : ''}`}
                  onClick={() => onUpdateSettings({ theme: 'dark' })}
                >
                  <Moon size={13} />
                  Dark
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${settings.theme === 'light' ? 'btn-accent' : ''}`}
                  onClick={() => onUpdateSettings({ theme: 'light' })}
                >
                  <Sun size={13} />
                  Bright
                </button>
              </div>
            </div>

            <div className="field">
              <span className="field-label">Target Simulator</span>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <button
                  type="button"
                  className={`btn btn-sm ${settings.simTarget === 'MSFS2024' ? 'btn-accent' : ''}`}
                  onClick={() => onUpdateSettings({ simTarget: 'MSFS2024' })}
                >
                  MSFS 2024
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${settings.simTarget === 'XPLANE12' ? 'btn-accent' : ''}`}
                  onClick={() => onUpdateSettings({ simTarget: 'XPLANE12' })}
                >
                  X-Plane 12
                </button>
              </div>
            </div>
          </div>

          {/* Display Scaling (Auto-fits window & monitor resolution) */}
          <div className="field">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span className="field-label">Display Scale</span>
              <span className="tag tag-muted" style={{ fontSize: 10.5 }}>
                {settings.uiScale === 'auto'
                  ? `AUTO · ${Math.round(activeScaleFactor * 100)}%`
                  : `${Math.round(Number(settings.uiScale) * 100)}% LOCKED`}
              </span>
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {UI_SCALE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={`btn btn-sm ${settings.uiScale === opt.value ? 'btn-accent' : ''}`}
                  style={{ flex: opt.value === 'auto' ? '1.3 1 auto' : '1 1 auto' }}
                  onClick={() => onUpdateSettings({ uiScale: opt.value })}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <span className="field-hint">
              Auto scales the EFB dynamically to your window and monitor size (1080p, 1440p, Ultrawide, 4K &amp; split-screen) without overlapping elements.
            </span>
          </div>

          <div className="rule" />

          {/* SimBrief Auto-Fetch Account */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <span className="panel-bar-title">SimBrief Dispatch Account</span>
            <div className="field">
              <label className="field-label" htmlFor="set-simbrief-user">
                SimBrief Username or Pilot ID
              </label>
              <input
                id="set-simbrief-user"
                className="input"
                value={settings.simbriefUsername}
                onChange={(e) => onUpdateSettings({ simbriefUsername: e.target.value })}
                placeholder="e.g. your_username or 123456"
              />
              <span className="field-hint">
                Automatically fetched on startup to load your latest SimBrief OFP.
              </span>
            </div>
          </div>

          <div className="rule" />

          {/* Weather & ATIS Keys (OS-encrypted in Electron) */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <span className="panel-bar-title">Weather & ATIS Credentials</span>
              {usingVault && (
                <span className="tag tag-ok">
                  <Lock size={11} />
                  OS ENCRYPTED
                </span>
              )}
            </div>

            {usingVault ? (
              <div className="split-2">
                <div className="field">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <label className="field-label" htmlFor="set-si-key">
                      SayIntentions.AI Key
                    </label>
                    {secretsStatus?.hasSayIntentionsKey && (
                      <span className="tag tag-ok">SAVED</span>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input
                      id="set-si-key"
                      type="password"
                      className="input mono"
                      value={siDraft}
                      onChange={(e) => setSiDraft(e.target.value)}
                      placeholder={
                        secretsStatus?.hasSayIntentionsKey ? '•••••••• (enter to replace)' : 'Pilot Portal → Account'
                      }
                    />
                    {siDraft.trim() ? (
                      <button
                        type="button"
                        className="btn btn-sm btn-accent"
                        disabled={savingKey === 'sayIntentionsApiKey'}
                        onClick={() => handleSave('sayIntentionsApiKey', siDraft)}
                      >
                        Save
                      </button>
                    ) : secretsStatus?.hasSayIntentionsKey ? (
                      <button
                        type="button"
                        className="btn btn-sm"
                        title="Remove saved key"
                        onClick={() => handleSave('sayIntentionsApiKey', '')}
                      >
                        <Trash2 size={13} />
                      </button>
                    ) : null}
                  </div>
                </div>

                <div className="field">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <label className="field-label" htmlFor="set-atisrelay-key">
                      ATIS Relay Key
                    </label>
                    {secretsStatus?.hasAtisRelayKey && <span className="tag tag-ok">SAVED</span>}
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input
                      id="set-atisrelay-key"
                      type="password"
                      className="input mono"
                      value={relayDraft}
                      onChange={(e) => setRelayDraft(e.target.value)}
                      placeholder={
                        secretsStatus?.hasAtisRelayKey ? '•••••••• (enter to replace)' : 'Optional X-Api-Key'
                      }
                    />
                    {relayDraft.trim() ? (
                      <button
                        type="button"
                        className="btn btn-sm btn-accent"
                        disabled={savingKey === 'atisRelayApiKey'}
                        onClick={() => handleSave('atisRelayApiKey', relayDraft)}
                      >
                        Save
                      </button>
                    ) : secretsStatus?.hasAtisRelayKey ? (
                      <button
                        type="button"
                        className="btn btn-sm"
                        title="Remove saved key"
                        onClick={() => handleSave('atisRelayApiKey', '')}
                      >
                        <Trash2 size={13} />
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>
            ) : (
              <div className="split-2">
                <div className="field">
                  <label className="field-label" htmlFor="set-si-key">
                    SayIntentions.AI API Key (Optional)
                  </label>
                  <input
                    id="set-si-key"
                    type="password"
                    className="input mono"
                    value={settings.sayIntentionsApiKey}
                    onChange={(e) => onUpdateSettings({ sayIntentionsApiKey: e.target.value })}
                    placeholder="Pilot Portal → Account"
                  />
                </div>

                <div className="field">
                  <label className="field-label" htmlFor="set-atisrelay-key">
                    ATIS Relay Key (Optional)
                  </label>
                  <input
                    id="set-atisrelay-key"
                    type="password"
                    className="input mono"
                    value={settings.atisRelayApiKey}
                    onChange={(e) => onUpdateSettings({ atisRelayApiKey: e.target.value })}
                    placeholder="Optional X-Api-Key"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="rule" />

          {/* ChartFox Procedure Charts (Free VATSIM AIP API) */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Map size={14} color="var(--accent)" />
                <span className="panel-bar-title">ChartFox Charts (VATSIM Free AIP)</span>
              </div>
              <a
                href="https://chartfox.org/"
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-sm"
                style={{ textDecoration: 'none' }}
              >
                <ExternalLink size={12} />
                chartfox.org
              </a>
            </div>

            <div className="field-hint">
              US airports load official FAA charts automatically without login. For Europe &amp; worldwide
              SID/STAR auto-filtering, connect ChartFox via Personal Access Token or VATSIM OAuth2 PKCE
              (ChartFox Account → API Access).
            </div>

            {usingVault ? (
              <div className="split-2">
                <div className="field">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <label className="field-label" htmlFor="set-cf-token">
                      ChartFox API / Bearer Token
                    </label>
                    {secretsStatus?.hasChartfoxToken && <span className="tag tag-ok">CONNECTED</span>}
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input
                      id="set-cf-token"
                      type="password"
                      className="input mono"
                      value={cfTokenDraft}
                      onChange={(e) => setCfTokenDraft(e.target.value)}
                      placeholder={
                        secretsStatus?.hasChartfoxToken ? '•••••••• (saved in vault)' : 'Paste Personal Access Token'
                      }
                    />
                    {cfTokenDraft.trim() ? (
                      <button
                        type="button"
                        className="btn btn-sm btn-accent"
                        disabled={savingKey === 'chartfoxToken'}
                        onClick={() => handleSave('chartfoxToken', cfTokenDraft)}
                      >
                        Save
                      </button>
                    ) : secretsStatus?.hasChartfoxToken ? (
                      <button
                        type="button"
                        className="btn btn-sm"
                        title="Disconnect ChartFox token"
                        onClick={() => handleSave('chartfoxToken', '')}
                      >
                        <Trash2 size={13} />
                      </button>
                    ) : null}
                  </div>
                </div>

                <div className="field">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <label className="field-label" htmlFor="set-cf-clientid">
                      ChartFox OAuth2 Client ID
                    </label>
                    {secretsStatus?.hasChartfoxClientId && <span className="tag tag-muted">SAVED</span>}
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input
                      id="set-cf-clientid"
                      type="text"
                      className="input mono"
                      value={cfClientIdDraft}
                      onChange={(e) => setCfClientIdDraft(e.target.value)}
                      placeholder={
                        secretsStatus?.hasChartfoxClientId ? 'Saved · click Sign In' : 'Optional OAuth2 Client ID'
                      }
                    />
                    <button
                      type="button"
                      className="btn btn-sm btn-accent"
                      disabled={oauthBusy || (!cfClientIdDraft.trim() && !secretsStatus?.hasChartfoxClientId)}
                      onClick={handleChartfoxOAuth}
                    >
                      {oauthBusy ? 'Waiting...' : 'VATSIM Login'}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="field">
                <label className="field-label" htmlFor="set-cf-token-web">
                  ChartFox API / Bearer Token (Dev / Browser Mode)
                </label>
                <input
                  id="set-cf-token-web"
                  type="password"
                  className="input mono"
                  value={settings.chartfoxToken || ''}
                  onChange={(e) => onUpdateSettings({ chartfoxToken: e.target.value })}
                  placeholder="Paste ChartFox Personal Access Token"
                />
              </div>
            )}

            {oauthMessage && <div className="info-box">{oauthMessage}</div>}
          </div>

          <div className="rule" />

          {/* Auto-Updater */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="panel-bar-title">Silent Auto-Updates</span>
                <span className="tag tag-muted">v{updaterState?.currentVersion || APP_VERSION}</span>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  id="settings-open-changelog-btn"
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    onClose();
                    onOpenChangelog();
                  }}
                >
                  <FileText size={13} />
                  Changelog
                </button>
                {updaterState?.status === 'downloaded' ? (
                  <button type="button" className="btn btn-sm btn-accent" onClick={onInstallUpdate}>
                    <Download size={13} />
                    Restart Now (v{updaterState.availableVersion})
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={onCheckUpdates}
                    disabled={
                      !updaterState ||
                      updaterState.status === 'checking' ||
                      updaterState.status === 'downloading'
                    }
                  >
                    <RefreshCw
                      size={13}
                      className={updaterState?.status === 'checking' ? 'spin' : ''}
                    />
                    {updaterState?.status === 'checking' ? 'Checking...' : 'Check Now'}
                  </button>
                )}
              </div>
            </div>

            <div className="info-box">
              {updaterState?.message ||
                'Checks GitHub Releases immediately on startup, downloads in the background, shows a 5-second restart countdown, and displays the Changelog after relaunch.'}
              {updaterState?.status === 'downloading' && (
                <div className="bar-track" style={{ marginTop: 8 }}>
                  <div
                    className="bar-fill"
                    style={{
                      width: `${updaterState.progressPercent}%`,
                      background: 'var(--accent)',
                    }}
                  />
                </div>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <button
              id="settings-start-tutorial-btn"
              type="button"
              className="btn"
              onClick={() => {
                onClose();
                onStartTutorial();
              }}
            >
              <BookOpen size={14} />
              Start Tutorial
            </button>
            <button type="button" className="btn btn-accent" onClick={onClose}>
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
