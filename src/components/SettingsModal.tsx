import { Cpu, Download, Key, Radio, RefreshCw, Volume2, X } from 'lucide-react';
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
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="BriefingX Settings">
      <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="panel-header" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
          <div className="panel-title-group" style={{ alignItems: 'flex-start', minWidth: 0 }}>
            <Key size={17} color="#38bdf8" style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <h2 className="panel-title">BriefingX Configuration & API Keys</h2>
              <div className="panel-subtitle">
                All credentials are stored locally on your machine (localStorage) — never sent anywhere except their respective official APIs
              </div>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            aria-label="Close"
            style={{ flexShrink: 0 }}
          >
            <X size={16} />
          </button>
        </div>

        <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {/* Weather & ATIS Integrations */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 600, fontSize: 13.5 }}>
              <Radio size={15} color="#f59e0b" />
              Weather & ATIS Providers
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="set-si-key">
                SayIntentions.AI Pilot API Key (Optional)
              </label>
              <input
                id="set-si-key"
                type="password"
                className="input-field mono"
                value={settings.sayIntentionsApiKey}
                onChange={(e) => onUpdateSettings({ sayIntentionsApiKey: e.target.value })}
                placeholder="Found in SayIntentions.AI Pilot Portal → Account"
              />
              <span className="form-hint">
                Enables live SayIntentions.AI METAR, TAF, and ATIS via portal.sayintentions.ai/api/mep/getWX
              </span>
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="set-atisrelay-key">
                ATIS Relay API Key (Optional — Free Tier Available)
              </label>
              <input
                id="set-atisrelay-key"
                type="password"
                className="input-field mono"
                value={settings.atisRelayApiKey}
                onChange={(e) => onUpdateSettings({ atisRelayApiKey: e.target.value })}
                placeholder="Optional X-Api-Key for extended real-world D-ATIS"
              />
              <span className="form-hint">
                US FAA D-ATIS (datis.clowd.io) and NOAA METAR/TAF work automatically without any key.
              </span>
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="set-batc-path">
                BeyondATC Player.log Path (Optional — Desktop Mode)
              </label>
              <input
                id="set-batc-path"
                className="input-field mono"
                value={settings.beyondAtcLogPath}
                onChange={(e) => onUpdateSettings({ beyondAtcLogPath: e.target.value })}
                placeholder="C:\Users\<Name>\AppData\LocalLow\SkirmishMode\BeyondATC\Player.log"
              />
              <span className="form-hint">
                Leave blank to auto-detect on Windows. Used to scan BeyondATC ATIS transmissions locally.
              </span>
            </div>
          </div>

          <div className="divider" style={{ margin: 0 }} />

          {/* TTS Voice Providers */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 600, fontSize: 13.5 }}>
              <Volume2 size={15} color="#38bdf8" />
              Text-to-Speech (TTS) Providers
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="set-tts-provider">
                Active TTS Engine
              </label>
              <select
                id="set-tts-provider"
                className="select-field"
                value={settings.ttsProvider}
                onChange={(e) =>
                  onUpdateSettings({ ttsProvider: e.target.value as TtsProvider })
                }
              >
                <option value="browser">Browser Web Speech API (Free · Default)</option>
                <option value="openai">OpenAI TTS (High Realism)</option>
                <option value="elevenlabs">ElevenLabs (Ultra-Natural Voice)</option>
              </select>
            </div>

            <div className="grid-2" style={{ gap: 12 }}>
              <div className="form-field">
                <label className="form-label" htmlFor="set-openai-key">
                  OpenAI API Key (Optional)
                </label>
                <input
                  id="set-openai-key"
                  type="password"
                  className="input-field mono"
                  value={settings.openaiApiKey}
                  onChange={(e) => onUpdateSettings({ openaiApiKey: e.target.value })}
                  placeholder="sk-..."
                />
              </div>
              <div className="form-field">
                <label className="form-label" htmlFor="set-openai-model">
                  OpenAI TTS Model
                </label>
                <select
                  id="set-openai-model"
                  className="select-field"
                  value={settings.openaiModel}
                  onChange={(e) => onUpdateSettings({ openaiModel: e.target.value })}
                >
                  <option value="gpt-4o-mini-tts">gpt-4o-mini-tts (Recommended)</option>
                  <option value="tts-1">tts-1 (Fast)</option>
                  <option value="tts-1-hd">tts-1-hd (HD Quality)</option>
                </select>
              </div>
            </div>

            <div className="grid-2" style={{ gap: 12 }}>
              <div className="form-field">
                <label className="form-label" htmlFor="set-el-key">
                  ElevenLabs API Key (Optional)
                </label>
                <input
                  id="set-el-key"
                  type="password"
                  className="input-field mono"
                  value={settings.elevenLabsApiKey}
                  onChange={(e) => onUpdateSettings({ elevenLabsApiKey: e.target.value })}
                  placeholder="sk_..."
                />
              </div>
              <div className="form-field">
                <label className="form-label" htmlFor="set-el-voice">
                  ElevenLabs Voice ID
                </label>
                <input
                  id="set-el-voice"
                  className="input-field mono"
                  value={settings.elevenLabsVoiceId}
                  onChange={(e) => onUpdateSettings({ elevenLabsVoiceId: e.target.value })}
                  placeholder="JBFqnCBsd6RMkjVDRZzb"
                />
              </div>
            </div>
          </div>

          <div className="divider" style={{ margin: 0 }} />

          {/* Simulator Bridge Status */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 600, fontSize: 13.5 }}>
              <Cpu size={15} color="#22c55e" />
              Simulator Bridge Architecture (MSFS 2024 & X-Plane 12)
            </div>
            <div className="grid-2" style={{ gap: 10 }}>
              <div className="metric-box">
                <span className="metric-box-label">MSFS 2024 Bridge</span>
                <span style={{ fontSize: 12.5, fontWeight: 600 }}>
                  {simBridge?.msfs2024.protocol || 'SimConnect (Windows Electron)'}
                </span>
                <span className="metric-box-sub">
                  {simBridge?.msfs2024.note || 'Prepared in electron/simBridge.cjs for live telemetry.'}
                </span>
              </div>
              <div className="metric-box">
                <span className="metric-box-label">X-Plane 12 Bridge</span>
                <span style={{ fontSize: 12.5, fontWeight: 600 }}>
                  {simBridge?.xplane12.protocol || 'X-Plane UDP (Port 49000 / 49707)'}
                </span>
                <span className="metric-box-sub">
                  {simBridge?.xplane12.note || 'UDP beacon discovery ready in Electron desktop mode.'}
                </span>
              </div>
            </div>
          </div>

          <div className="divider" style={{ margin: 0 }} />

          {/* Auto-Updater & App Version */}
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
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 600, fontSize: 13.5 }}>
                <Download size={15} color="#38bdf8" />
                Auto-Updates & App Version
                <span className="badge badge-neutral">
                  v{updaterState?.currentVersion || '1.0.0'}
                </span>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                {updaterState?.status === 'downloaded' ? (
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={onInstallUpdate}
                  >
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
            </div>

            <div className="metric-box">
              <span className="metric-box-label">
                Auto-Updater Status ({updaterState?.status || 'web preview'})
              </span>
              <span style={{ fontSize: 12.5, color: 'var(--text-primary)' }}>
                {updaterState?.message ||
                  'Checks GitHub Releases automatically on startup and every 4 hours when installed via the BriefingX Windows Installer.'}
              </span>
              {updaterState?.status === 'downloading' && (
                <div className="weight-bar-track" style={{ marginTop: 6 }}>
                  <div
                    className="weight-bar-fill"
                    style={{
                      width: `${updaterState.progressPercent}%`,
                      backgroundColor: '#38bdf8',
                    }}
                  />
                </div>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-primary" onClick={onClose}>
              Save & Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
