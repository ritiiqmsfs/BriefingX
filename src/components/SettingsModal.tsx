import { Download, FileText, Moon, RefreshCw, Sun, X } from 'lucide-react';
import { APP_VERSION } from '../data/changelog';
import type { AppSettings, SimBridgeStatus, UpdaterState } from '../types/aviation';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  simBridge: SimBridgeStatus | null;
  updaterState: UpdaterState | null;
  onCheckUpdates: () => void;
  onInstallUpdate: () => void;
  onOpenChangelog: () => void;
}

export function SettingsModal({
  open,
  onClose,
  settings,
  onUpdateSettings,
  simBridge,
  updaterState,
  onCheckUpdates,
  onInstallUpdate,
  onOpenChangelog,
}: SettingsModalProps) {
  if (!open) return null;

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
              Stored locally on your machine — never shared with third parties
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

          {/* Weather & ATIS Keys */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <span className="panel-bar-title">Weather & ATIS Credentials</span>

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

            <div className="split-2">
              <div className="info-box">
                <div className="k-label">MSFS 2024 Bridge</div>
                <div style={{ marginTop: 3, fontWeight: 500 }}>
                  {simBridge?.msfs2024.protocol || 'SimConnect (Windows)'}
                </div>
              </div>
              <div className="info-box">
                <div className="k-label">X-Plane 12 Bridge</div>
                <div style={{ marginTop: 3, fontWeight: 500 }}>
                  {simBridge?.xplane12.protocol || 'UDP Port 49000'}
                </div>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-accent" onClick={onClose}>
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
