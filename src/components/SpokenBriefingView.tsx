import { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Pause,
  Play,
  Settings,
  Square,
  Volume2,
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

  const isThisPhaseActive =
    activePhasePlaying === phase &&
    (ttsStatus === 'playing' || ttsStatus === 'paused' || ttsStatus === 'loading');

  const missingCloudKey =
    (settings.ttsProvider === 'openai' && !settings.openaiApiKey.trim()) ||
    (settings.ttsProvider === 'elevenlabs' && !settings.elevenLabsApiKey.trim());

  const handleCopyScript = async () => {
    const fullText = chapters
      .map((c) => `${c.title}\n${showPhoneticText ? c.spokenText : c.displayText}`)
      .join('\n\n');
    try {
      await navigator.clipboard.writeText(fullText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Audio Studio Card — Spacious, Zero-Overlap Layout */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              <Volume2 size={17} color="var(--accent)" />
              Voice & Playback Configuration
            </h2>
            <div className="card-desc">
              Standard Aviation English Captain Briefing · Browser TTS (Free) or OpenAI / ElevenLabs AI
            </div>
          </div>

          <div className="segmented" style={{ width: 240 }}>
            <button
              type="button"
              className={phase === 'departure' ? 'active' : ''}
              onClick={() => onPhaseChange('departure')}
            >
              Departure
            </button>
            <button
              type="button"
              className={phase === 'arrival' ? 'active' : ''}
              onClick={() => onPhaseChange('arrival')}
            >
              Arrival
            </button>
          </div>
        </div>

        <div className="card-body">
          {/* Row 1: Clean 2-column dropdowns (never cramped) */}
          <div className="grid-2">
            <div className="field">
              <label className="field-label" htmlFor="tts-provider-select">
                Text-to-Speech Engine
              </label>
              <select
                id="tts-provider-select"
                className="select"
                value={settings.ttsProvider}
                onChange={(e) =>
                  onUpdateSettings({ ttsProvider: e.target.value as TtsProvider })
                }
              >
                <option value="browser">Browser TTS (Free · Instant)</option>
                <option value="openai">OpenAI TTS (Cloud AI · API Key)</option>
                <option value="elevenlabs">ElevenLabs (Cloud AI · API Key)</option>
              </select>
            </div>

            {settings.ttsProvider === 'browser' && (
              <div className="field">
                <label className="field-label" htmlFor="browser-voice-select">
                  System Voice
                </label>
                <select
                  id="browser-voice-select"
                  className="select"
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
              <div className="field">
                <label className="field-label" htmlFor="openai-voice-select">
                  OpenAI Voice
                </label>
                <select
                  id="openai-voice-select"
                  className="select"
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
              <div className="field">
                <label className="field-label" htmlFor="el-voice-input">
                  ElevenLabs Voice ID
                </label>
                <input
                  id="el-voice-input"
                  className="input mono"
                  value={settings.elevenLabsVoiceId}
                  onChange={(e) => onUpdateSettings({ elevenLabsVoiceId: e.target.value })}
                  placeholder="JBFqnCBsd6RMkjVDRZzb"
                />
              </div>
            )}
          </div>

          {/* Row 2: Dedicated Speed Slider */}
          <div className="field">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label className="field-label" htmlFor="tts-rate-slider">
                Speaking Cadence
              </label>
              <span className="pill pill-muted">{settings.ttsRate.toFixed(2)}x</span>
            </div>
            <input
              id="tts-rate-slider"
              type="range"
              min="0.8"
              max="1.35"
              step="0.05"
              value={settings.ttsRate}
              onChange={(e) => onUpdateSettings({ ttsRate: Number(e.target.value) })}
              style={{ width: '100%', accentColor: 'var(--accent)' }}
            />
          </div>

          {/* Row 3: Custom Non-Overlapping Toggle Switches */}
          <div className="grid-2">
            <div
              role="switch"
              tabIndex={0}
              aria-checked={settings.usePhoneticReadout}
              className="toggle-row"
              onClick={() =>
                onUpdateSettings({ usePhoneticReadout: !settings.usePhoneticReadout })
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onUpdateSettings({ usePhoneticReadout: !settings.usePhoneticReadout });
                }
              }}
            >
              <div className="toggle-row-text">
                <span className="toggle-row-title">Aviation Phonetics</span>
                <span className="toggle-row-desc">
                  Reads runways, FL & QNH phonetically (&ldquo;two five center&rdquo;)
                </span>
              </div>
              <div className="switch-track" data-checked={settings.usePhoneticReadout}>
                <div className="switch-thumb" />
              </div>
            </div>

            <div
              role="switch"
              tabIndex={0}
              aria-checked={showPhoneticText}
              className="toggle-row"
              onClick={() => setShowPhoneticText((v) => !v)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setShowPhoneticText((v) => !v);
                }
              }}
            >
              <div className="toggle-row-text">
                <span className="toggle-row-title">Preview Spoken Script</span>
                <span className="toggle-row-desc">
                  Show exact phonetic phrasing inside the chapters below
                </span>
              </div>
              <div className="switch-track" data-checked={showPhoneticText}>
                <div className="switch-thumb" />
              </div>
            </div>
          </div>

          {missingCloudKey && (
            <div className="callout callout-warn">
              <span>
                No API key configured for <strong>{settings.ttsProvider}</strong>. Open{' '}
                <button
                  type="button"
                  onClick={onOpenSettings}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: 'inherit',
                    textDecoration: 'underline',
                    fontWeight: 700,
                    cursor: 'pointer',
                    padding: 0,
                  }}
                >
                  Settings
                </button>{' '}
                to enter your key, or switch to free <strong>Browser TTS</strong>.
              </span>
            </div>
          )}

          {ttsError && <div className="callout callout-danger">{ttsError}</div>}

          {/* Action Bar */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              flexWrap: 'wrap',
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
                  ? 'Synthesizing...'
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

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-sm" onClick={handleCopyScript}>
                {copied ? <Check size={13} color="var(--ok)" /> : <Copy size={13} />}
                {copied ? 'Copied' : 'Copy Script'}
              </button>
              {lastAudioDownload && (
                <a
                  href={lastAudioDownload.url}
                  download={lastAudioDownload.filename}
                  className="btn btn-sm"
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
        </div>
      </section>

      {/* Briefing Script Chapters */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {chapters.map((chapter, idx) => {
          const speaking =
            activePhasePlaying === phase &&
            activeChapterIndex === idx &&
            (ttsStatus === 'playing' || ttsStatus === 'paused' || ttsStatus === 'loading');

          return (
            <article key={chapter.id} className={`chapter-item ${speaking ? 'speaking' : ''}`}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>{chapter.title}</h3>
                  <span className="pill pill-accent">{chapter.badge}</span>
                  {speaking && (
                    <span className="pill pill-ok">{ttsStatus.toUpperCase()}</span>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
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
                    From Here
                  </button>
                </div>
              </div>

              <p style={{ margin: 0, fontSize: 14, lineHeight: 1.65, color: 'var(--text-secondary)' }}>
                {showPhoneticText ? chapter.spokenText : chapter.displayText}
              </p>
            </article>
          );
        })}
      </div>
    </div>
  );
}
