import { Cpu, Download, Key, Moon, Radio, RefreshCw, Sun, Volume2, X } from 'lucide-react';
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
      className="modal-overlay"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="BriefingX Settings"
    >
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 className="card-title">
              <Key size={17} color="var(--accent)" />
              Settings, API Keys & Auto-Updates
            </h2>
            <div className="card-desc">
              Saved locally on your machine — never shared with third parties
            </div>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={17} />
          </button>
        </div>

        <div className="modal-body">
          {/* Appearance & Simulator */}
          <div className="grid-2">
            <div className="field">
              <span className="field-label">Appearance</span>
              <div className="segmented">
                <button
                  type="button"
                  className={settings.theme === 'light' ? 'active' : ''}
                  onClick={() => onUpdateSettings({ theme: 'light' })}
                >
                  <Sun size={14} />
                  Bright
                </button>
                <button
                  type="button"
                  className={settings.theme === 'dark' ? 'active' : ''}
                  onClick={() => onUpdateSettings({ theme: 'dark' })}
                >
                  <Moon size={14} />
                  Dark
                </button>
              </div>
            </div>

            <div className="field">
              <span className="field-label">Target Simulator</span>
              <div className="segmented">
                <button
                  type="button"
                  className={settings.simTarget === 'MSFS2024' ? 'active' : ''}
                  onClick={() => onUpdateSettings({ simTarget: 'MSFS2024' })}
                >
                  MSFS 2024
                </button>
                <button
                  type="button"
                  className={settings.simTarget === 'XPLANE12' ? 'active' : ''}
                  onClick={() => onUpdateSettings({ simTarget: 'XPLANE12' })}
                >
                  X-Plane 12
                </button>
              </div>
            </div>
          </div>

          <div className="divider" />

          {/* Weather & ATIS Integrations */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="card-title" style={{ fontSize: 14 }}>
              <Radio size={15} color="var(--warn)" />
              Weather & ATIS Keys
            </div>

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
                placeholder="Found in SayIntentions.AI Pilot Portal → Account"
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="set-atisrelay-key">
                ATIS Relay API Key (Optional)
              </label>
              <input
                id="set-atisrelay-key"
                type="password"
                className="input mono"
                value={settings.atisRelayApiKey}
                onChange={(e) => onUpdateSettings({ atisRelayApiKey: e.target.value })}
                placeholder="Optional X-Api-Key for extended global D-ATIS"
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="set-batc-path">
                BeyondATC Player.log Path (Optional — Windows Desktop)
              </label>
              <input
                id="set-batc-path"
                className="input mono"
                value={settings.beyondAtcLogPath}
                onChange={(e) => onUpdateSettings({ beyondAtcLogPath: e.target.value })}
                placeholder="Leave blank to auto-detect on Windows"
              />
            </div>
          </div>

          <div className="divider" />

          {/* TTS Providers */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="card-title" style={{ fontSize: 14 }}>
              <Volume2 size={15} color="var(--accent)" />
              Text-to-Speech (TTS) Providers
            </div>

            <div className="field">
              <label className="field-label" htmlFor="set-tts-provider">
                Active TTS Engine
              </label>
              <select
                id="set-tts-provider"
                className="select"
                value={settings.ttsProvider}
                onChange={(e) => onUpdateSettings({ ttsProvider: e.target.value as TtsProvider })}
              >
                <option value="browser">Browser Web Speech API (Free · Default)</option>
                <option value="openai">OpenAI TTS (Cloud AI Voice)</option>
                <option value="elevenlabs">ElevenLabs (Cloud AI Voice)</option>
              </select>
            </div>

            <div className="grid-2">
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

            <div className="grid-2">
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

          <div className="divider" />

          {/* Auto-Updater */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                flexWrap: 'wrap',
              }}
            >
              <div className="card-title" style={{ fontSize: 14 }}>
                <Download size={15} color="var(--accent)" />
                Auto-Updates
                <span className="pill pill-muted">v{updaterState?.currentVersion || '1.0.1'}</span>
              </div>
              {updaterState?.status === 'downloaded' ? (
                <button type="button" className="btn btn-sm btn-primary" onClick={onInstallUpdate}>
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
                  {updaterState?.status === 'checking' ? 'Checking...' : 'Check for Updates'}
                </button>
              )}
            </div>

            <div className="stat-tile">
              <span className="stat-label">Status ({updaterState?.status || 'ready'})</span>
              <span style={{ fontSize: 13 }}>
                {updaterState?.message ||
                  'Checks GitHub Releases automatically on launch and every 4 hours.'}
              </span>
              {updaterState?.status === 'downloading' && (
                <div className="meter-track" style={{ marginTop: 6 }}>
                  <div
                    className="meter-fill"
                    style={{
                      width: `${updaterState.progressPercent}%`,
                      background: 'var(--accent)',
                    }}
                  />
                </div>
              )}
            </div>
          </div>

          {/* Sim Bridge summary */}
          <div className="grid-2" style={{ gap: 10 }}>
            <div className="stat-tile">
              <span className="stat-label">
                <Cpu size={11} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                MSFS 2024 Bridge
              </span>
              <span style={{ fontSize: 12.5, fontWeight: 600 }}>
                {simBridge?.msfs2024.protocol || 'SimConnect (Windows)'}
              </span>
            </div>
            <div className="stat-tile">
              <span className="stat-label">
                <Cpu size={11} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                X-Plane 12 Bridge
              </span>
              <span style={{ fontSize: 12.5, fontWeight: 600 }}>
                {simBridge?.xplane12.protocol || 'UDP Port 49000'}
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-primary" onClick={onClose}>
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
