import { useState } from 'react';
import { Check, Copy, Download, Pause, Play, Square } from 'lucide-react';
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
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div className="section-head">
        <div>
          <h1 className="section-title">Spoken Briefing Studio</h1>
          <div className="section-sub">
            Standard Aviation English captain readout synthesized from live flight data
          </div>
        </div>
        <div className="subtabs" style={{ borderBottom: 'none' }}>
          <button
            type="button"
            className={`subtab ${phase === 'departure' ? 'active' : ''}`}
            onClick={() => onPhaseChange('departure')}
          >
            Departure Script
          </button>
          <button
            type="button"
            className={`subtab ${phase === 'arrival' ? 'active' : ''}`}
            onClick={() => onPhaseChange('arrival')}
          >
            Arrival Script
          </button>
        </div>
      </div>

      {/* Audio Configuration Panel */}
      <section className="panel">
        <div className="panel-bar">
          <h2 className="panel-bar-title">Voice Engine & Playback</h2>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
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
              API Keys
            </button>
          </div>
        </div>

        <div className="panel-pad" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className="split-2">
            <div className="field">
              <label className="field-label" htmlFor="tts-provider-select">
                TTS Engine
              </label>
              <select
                id="tts-provider-select"
                className="select"
                value={settings.ttsProvider}
                onChange={(e) =>
                  onUpdateSettings({ ttsProvider: e.target.value as TtsProvider })
                }
              >
                <option value="browser">Browser TTS (Free · Local)</option>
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
                  <option value="fable">Fable (British)</option>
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

          <div className="field">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label className="field-label" htmlFor="tts-rate-slider">
                Speaking Cadence
              </label>
              <span className="tag tag-muted">{settings.ttsRate.toFixed(2)}x</span>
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

          <div className="split-2">
            <div
              role="switch"
              tabIndex={0}
              aria-checked={settings.usePhoneticReadout}
              className="bx-switch-row"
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
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <strong style={{ fontSize: 13.5 }}>Aviation Phonetics</strong>
                <span style={{ fontSize: 12, color: 'var(--text-2)' }}>
                  Spoken runways, QNH & FL (&ldquo;runway two five center&rdquo;)
                </span>
              </div>
              <div className="bx-switch-track" data-on={settings.usePhoneticReadout}>
                <div className="bx-switch-knob" />
              </div>
            </div>

            <div
              role="switch"
              tabIndex={0}
              aria-checked={showPhoneticText}
              className="bx-switch-row"
              onClick={() => setShowPhoneticText((v) => !v)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setShowPhoneticText((v) => !v);
                }
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <strong style={{ fontSize: 13.5 }}>Preview Raw Spoken Text</strong>
                <span style={{ fontSize: 12, color: 'var(--text-2)' }}>
                  Display phonetic readout text in chapter timeline below
                </span>
              </div>
              <div className="bx-switch-track" data-on={showPhoneticText}>
                <div className="bx-switch-knob" />
              </div>
            </div>
          </div>

          {missingCloudKey && (
            <div className="notice notice-warn">
              <span>
                Add your <strong>{settings.ttsProvider}</strong> API key in Settings, or switch to
                free <strong>Browser TTS</strong>.
              </span>
              <button type="button" className="btn btn-sm" onClick={onOpenSettings}>
                Open Settings
              </button>
            </div>
          )}

          {ttsError && <div className="notice notice-danger">{ttsError}</div>}

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <button
              id="tts-play-all-btn"
              type="button"
              className="btn btn-accent"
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
        </div>
      </section>

      {/* Chapter Timeline Panel */}
      <section className="panel">
        <div className="panel-bar">
          <h2 className="panel-bar-title">
            {phase === 'departure' ? 'Departure' : 'Arrival'} Briefing Chapters
          </h2>
          <span className="mono" style={{ fontSize: 11.5, color: 'var(--text-3)' }}>
            {chapters.length} CHAPTERS
          </span>
        </div>

        <div>
          {chapters.map((chapter, idx) => {
            const speaking =
              activePhasePlaying === phase &&
              activeChapterIndex === idx &&
              (ttsStatus === 'playing' || ttsStatus === 'paused' || ttsStatus === 'loading');

            return (
              <article key={chapter.id} className={`chapter-row ${speaking ? 'speaking' : ''}`}>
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
                    <h3 className="display" style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>
                      {chapter.title}
                    </h3>
                    <span className="tag tag-muted">{chapter.badge}</span>
                    {speaking && <span className="tag tag-ok">{ttsStatus}</span>}
                  </div>

                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={missingCloudKey}
                      onClick={() => onPlaySingleChapter(phase, idx)}
                    >
                      <Play size={12} />
                      Play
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

                <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.65, color: 'var(--text-2)' }}>
                  {showPhoneticText ? chapter.spokenText : chapter.displayText}
                </p>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
