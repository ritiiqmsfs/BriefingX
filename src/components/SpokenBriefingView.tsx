import { useState } from 'react';
import {
  Copy,
  Download,
  Pause,
  Play,
  Settings,
  Square,
  Volume2,
  Check,
} from 'lucide-react';
import type { AppSettings, BriefingChapter, TtsProvider } from '../types/aviation';

interface SpokenBriefingViewProps {
  phase: 'departure' | 'arrival';
  onPhaseChange: (phase: 'departure' | 'arrival') => void;
  chapters: BriefingChapter[];
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  browserVoices: SpeechSynthesisVoice[];
  ttsStatus: 'idle' | 'loading' | 'playing' | 'paused' | 'error';
  ttsError: string | null;
  activeChapterIndex: number | null;
  activePhasePlaying: 'departure' | 'arrival' | null;
  lastAudioDownload: { url: string; filename: string } | null;
  onPlayAll: (phase: 'departure' | 'arrival', startIndex?: number) => void;
  onPlaySingleChapter: (phase: 'departure' | 'arrival', index: number) => void;
  onTogglePause: () => void;
  onStop: () => void;
  onOpenSettings: () => void;
}

export function SpokenBriefingView({
  phase,
  onPhaseChange,
  chapters,
  settings,
  onUpdateSettings,
  browserVoices,
  ttsStatus,
  ttsError,
  activeChapterIndex,
  activePhasePlaying,
  lastAudioDownload,
  onPlayAll,
  onPlaySingleChapter,
  onTogglePause,
  onStop,
  onOpenSettings,
}: SpokenBriefingViewProps) {
  const [showPhoneticText, setShowPhoneticText] = useState(false);
  const [copied, setCopied] = useState(false);

  const isThisPhaseActive = activePhasePlaying === phase && (ttsStatus === 'playing' || ttsStatus === 'paused' || ttsStatus === 'loading');

  const handleCopyFullScript = async () => {
    const fullText = chapters
      .map((c) => `${c.title}\n${showPhoneticText ? c.spokenText : c.displayText}`)
      .join('\n\n');
    try {
      await navigator.clipboard.writeText(fullText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const missingCloudKey =
    (settings.ttsProvider === 'openai' && !settings.openaiApiKey.trim()) ||
    (settings.ttsProvider === 'elevenlabs' && !settings.elevenLabsApiKey.trim());

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700, letterSpacing: '-0.02em' }}>
            Spoken Flight Deck Briefing (Text-to-Speech)
          </h1>
          <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>
            Standard Aviation English captain briefing synthesized directly from your live OFP, METAR, ATIS & EOP
          </div>
        </div>

        <div className="sim-toggle" role="tablist" aria-label="Briefing Phase">
          <button
            type="button"
            className={phase === 'departure' ? 'active' : ''}
            onClick={() => onPhaseChange('departure')}
          >
            Departure Briefing
          </button>
          <button
            type="button"
            className={phase === 'arrival' ? 'active' : ''}
            onClick={() => onPhaseChange('arrival')}
          >
            Arrival Briefing
          </button>
        </div>
      </div>

      {/* Master Audio Control Panel */}
      <section className="panel">
        <div className="panel-header">
          <div className="panel-title-group">
            <Volume2 size={17} color="#38bdf8" />
            <div>
              <h2 className="panel-title">Audio Studio & Voice Engine</h2>
              <div className="panel-subtitle">
                Free built-in Browser TTS or optional Cloud AI Voices (OpenAI / ElevenLabs)
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-sm" onClick={handleCopyFullScript}>
              {copied ? <Check size={13} color="#4ade80" /> : <Copy size={13} />}
              {copied ? 'Script Copied' : 'Copy Script'}
            </button>
            {lastAudioDownload && (
              <a
                href={lastAudioDownload.url}
                download={lastAudioDownload.filename}
                className="btn btn-sm btn-amber"
                style={{ textDecoration: 'none' }}
              >
                <Download size={13} />
                Download MP3
              </a>
            )}
            <button type="button" className="btn btn-sm" onClick={onOpenSettings}>
              <Settings size={13} />
              API Keys
            </button>
          </div>
        </div>

        <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="grid-4">
            <div className="form-field">
              <label className="form-label" htmlFor="tts-provider-select">
                TTS Engine
              </label>
              <select
                id="tts-provider-select"
                className="select-field"
                value={settings.ttsProvider}
                onChange={(e) =>
                  onUpdateSettings({ ttsProvider: e.target.value as TtsProvider })
                }
              >
                <option value="browser">Browser TTS (Free · Offline)</option>
                <option value="openai">OpenAI TTS (AI Voice · API Key)</option>
                <option value="elevenlabs">ElevenLabs (AI Voice · API Key)</option>
              </select>
            </div>

            {settings.ttsProvider === 'browser' && (
              <div className="form-field">
                <label className="form-label" htmlFor="browser-voice-select">
                  System Voice
                </label>
                <select
                  id="browser-voice-select"
                  className="select-field"
                  value={settings.browserVoiceName}
                  onChange={(e) => onUpdateSettings({ browserVoiceName: e.target.value })}
                >
                  <option value="">Auto (Best English Voice)</option>
                  {browserVoices.map((v) => (
                    <option key={v.name} value={v.name}>
                      {v.name} ({v.lang})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {settings.ttsProvider === 'openai' && (
              <div className="form-field">
                <label className="form-label" htmlFor="openai-voice-select">
                  OpenAI Voice
                </label>
                <select
                  id="openai-voice-select"
                  className="select-field"
                  value={settings.openaiVoice}
                  onChange={(e) => onUpdateSettings({ openaiVoice: e.target.value })}
                >
                  <option value="onyx">Onyx (Deep Captain)</option>
                  <option value="echo">Echo (Calm Male)</option>
                  <option value="alloy">Alloy (Neutral)</option>
                  <option value="fable">Fable (British Accent)</option>
                  <option value="nova">Nova (Clear Female)</option>
                  <option value="shimmer">Shimmer (Warm Female)</option>
                </select>
              </div>
            )}

            {settings.ttsProvider === 'elevenlabs' && (
              <div className="form-field">
                <label className="form-label">ElevenLabs Voice ID</label>
                <input
                  className="input-field mono"
                  value={settings.elevenLabsVoiceId}
                  onChange={(e) => onUpdateSettings({ elevenLabsVoiceId: e.target.value })}
                  placeholder="JBFqnCBsd6RMkjVDRZzb"
                />
              </div>
            )}

            <div className="form-field">
              <label className="form-label" htmlFor="tts-rate-select">
                Speaking Cadence ({settings.ttsRate.toFixed(2)}x)
              </label>
              <input
                id="tts-rate-select"
                type="range"
                min="0.8"
                max="1.35"
                step="0.05"
                value={settings.ttsRate}
                onChange={(e) => onUpdateSettings({ ttsRate: Number(e.target.value) })}
                style={{ accentColor: '#38bdf8', marginTop: 8 }}
              />
            </div>

            <div className="form-field">
              <label className="form-label">Readout Style</label>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 12.5,
                  color: 'var(--text-primary)',
                  marginTop: 6,
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={settings.usePhoneticReadout}
                  onChange={(e) => onUpdateSettings({ usePhoneticReadout: e.target.checked })}
                />
                Aviation Phonetics ("two five center")
              </label>
            </div>
          </div>

          {missingCloudKey && (
            <div className="alert-bar alert-caution">
              <span>
                No API key configured for <strong>{settings.ttsProvider}</strong>. Open{' '}
                <button
                  type="button"
                  onClick={onOpenSettings}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#fbbf24',
                    textDecoration: 'underline',
                    cursor: 'pointer',
                    padding: 0,
                    fontWeight: 600,
                  }}
                >
                  Settings
                </button>{' '}
                to add your API key, or switch to free <strong>Browser TTS</strong>.
              </span>
            </div>
          )}

          {ttsError && <div className="alert-bar alert-warning">{ttsError}</div>}

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 12,
              paddingTop: 4,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <button
                id="tts-play-all-btn"
                type="button"
                className="btn btn-primary"
                disabled={missingCloudKey || ttsStatus === 'loading'}
                onClick={() => onPlayAll(phase, 0)}
              >
                <Play size={15} />
                {ttsStatus === 'loading' && isThisPhaseActive
                  ? 'Synthesizing Audio...'
                  : `Play Full ${phase === 'departure' ? 'Departure' : 'Arrival'} Briefing`}
              </button>

              {isThisPhaseActive && (
                <>
                  <button type="button" className="btn" onClick={onTogglePause}>
                    {ttsStatus === 'paused' ? <Play size={14} /> : <Pause size={14} />}
                    {ttsStatus === 'paused' ? 'Resume' : 'Pause'}
                  </button>
                  <button type="button" className="btn btn-danger" onClick={onStop}>
                    <Square size={14} />
                    Stop
                  </button>
                </>
              )}
            </div>

            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
                fontSize: 12,
                color: 'var(--text-secondary)',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={showPhoneticText}
                onChange={(e) => setShowPhoneticText(e.target.checked)}
              />
              Preview raw TTS phonetic phrasing
            </label>
          </div>
        </div>
      </section>

      {/* Interactive Chapters */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {chapters.map((chapter, idx) => {
          const isSpeakingThis =
            activePhasePlaying === phase &&
            activeChapterIndex === idx &&
            (ttsStatus === 'playing' || ttsStatus === 'paused' || ttsStatus === 'loading');

          return (
            <article
              key={chapter.id}
              className={`chapter-card ${isSpeakingThis ? 'speaking' : ''}`}
            >
              <div className="chapter-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <h3 style={{ margin: 0, fontSize: 14.5, fontWeight: 600 }}>{chapter.title}</h3>
                  <span className="badge badge-sky">{chapter.badge}</span>
                  {isSpeakingThis && (
                    <span className="badge badge-emerald">
                      {ttsStatus === 'loading'
                        ? 'SYNTHESIZING'
                        : ttsStatus === 'paused'
                        ? 'PAUSED'
                        : 'SPEAKING NOW'}
                    </span>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={missingCloudKey}
                    onClick={() => onPlaySingleChapter(phase, idx)}
                  >
                    <Play size={12} />
                    Play Section
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    disabled={missingCloudKey}
                    onClick={() => onPlayAll(phase, idx)}
                  >
                    Play From Here
                  </button>
                </div>
              </div>
              <p className="chapter-text">
                {showPhoneticText ? chapter.spokenText : chapter.displayText}
              </p>
            </article>
          );
        })}
      </div>
    </div>
  );
}
