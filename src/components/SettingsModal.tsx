import { Download, Moon, RefreshCw, Sun, X } from 'lucide-react';
import type { AppSettings, SimBridgeStatus, TtsProvider, UpdaterState } from '../types/aviation';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  simBridge: SimBridgeStatus | null;
  updaterState: UpdaterState | null;
  onCheckUpdates: () => void;
  onInstallUpdate: () => void;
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
            <h2 className="panel-bar-title" style={{ fontSize: 16 }}>
              Settings, API Keys & Updates
            </h2>
            <div style={{ fontSize: 12.5, color: 'var(--text-2)', marginTop: 3 }}>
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

          {/* Weather & ATIS Keys */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <span className="panel-bar-title">Weather & ATIS Credentials</span>

            <div className="field">
              <label className="field-label" htmlFor="set-si-key">
                SayIntentions.AI Pilot API Key (Optional)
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

            <div className="split-2">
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

              <div className="field">
                <label className="field-label" htmlFor="set-batc-path">
                  BeyondATC Player.log Path
                </label>
                <input
                  id="set-batc-path"
                  className="input mono"
                  value={settings.beyondAtcLogPath}
                  onChange={(e) => onUpdateSettings({ beyondAtcLogPath: e.target.value })}
                  placeholder="Auto-detect on Windows"
                />
              </div>
            </div>
          </div>

          <div className="rule" />

          {/* TTS Keys */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <span className="panel-bar-title">Text-to-Speech (TTS)</span>

            <div className="field">
              <label className="field-label" htmlFor="set-tts-provider">
                Active Engine
              </label>
              <select
                id="set-tts-provider"
                className="select"
                value={settings.ttsProvider}
                onChange={(e) => onUpdateSettings({ ttsProvider: e.target.value as TtsProvider })}
              >
                <option value="browser">Browser Web Speech API (Free)</option>
                <option value="openai">OpenAI TTS (Cloud AI)</option>
                <option value="elevenlabs">ElevenLabs (Cloud AI)</option>
              </select>
            </div>

            <div className="split-2">
              <div className="field">
                <label className="field-label" htmlFor="set-openai-key">
                  OpenAI API Key
                </label>
                <input
                  id="set-openai-key"
                  type="password"
                  className="input mono"
                  value={settings.openaiApiKey}
                  onChange={(e) => onUpdateSettings({ openaiApiKey: e.target.value })}
                  placeholder="sk-..."
                />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="set-openai-model">
                  OpenAI Model
                </label>
                <select
                  id="set-openai-model"
                  className="select"
                  value={settings.openaiModel}
                  onChange={(e) => onUpdateSettings({ openaiModel: e.target.value })}
                >
                  <option value="gpt-4o-mini-tts">gpt-4o-mini-tts</option>
                  <option value="tts-1">tts-1</option>
                  <option value="tts-1-hd">tts-1-hd</option>
                </select>
              </div>
            </div>

            <div className="split-2">
              <div className="field">
                <label className="field-label" htmlFor="set-el-key">
                  ElevenLabs API Key
                </label>
                <input
                  id="set-el-key"
                  type="password"
                  className="input mono"
                  value={settings.elevenLabsApiKey}
                  onChange={(e) => onUpdateSettings({ elevenLabsApiKey: e.target.value })}
                  placeholder="sk_..."
                />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="set-el-voice">
                  ElevenLabs Voice ID
                </label>
                <input
                  id="set-el-voice"
                  className="input mono"
                  value={settings.elevenLabsVoiceId}
                  onChange={(e) => onUpdateSettings({ elevenLabsVoiceId: e.target.value })}
                  placeholder="JBFqnCBsd6RMkjVDRZzb"
                />
              </div>
            </div>
          </div>

          <div className="rule" />

          {/* Auto-Updater */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="panel-bar-title">Silent Auto-Updates</span>
                <span className="tag tag-muted">v{updaterState?.currentVersion || '1.0.3'}</span>
              </div>
              {updaterState?.status === 'downloaded' ? (
                <button type="button" className="btn btn-sm btn-accent" onClick={onInstallUpdate}>
                  <Download size={13} />
                  Restart & Install v{updaterState.availableVersion}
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

            <div className="raw-block" style={{ fontFamily: 'var(--font-sans)', fontSize: 13 }}>
              {updaterState?.message ||
                'Checks GitHub Releases immediately on startup, downloads in the background, and installs silently without prompts.'}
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
              <div className="raw-block" style={{ fontSize: 12 }}>
                <div className="k-label">MSFS 2024 Bridge</div>
                <div>{simBridge?.msfs2024.protocol || 'SimConnect (Windows)'}</div>
              </div>
              <div className="raw-block" style={{ fontSize: 12 }}>
                <div className="k-label">X-Plane 12 Bridge</div>
                <div>{simBridge?.xplane12.protocol || 'UDP Port 49000'}</div>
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
