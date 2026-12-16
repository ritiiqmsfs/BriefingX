import type { AppSettings, BriefingChapter } from '../types/aviation';
import { requestElevenLabsTts, requestOpenAITts } from './apiClient';

export interface TtsPlaybackCallbacks {
  onStartChapter: (chapterIndex: number) => void;
  onStatusChange: (status: 'idle' | 'loading' | 'playing' | 'paused' | 'error', error?: string) => void;
  onAudioReady?: (audioUrl: string, filename: string) => void;
}

class BriefingTtsController {
  private currentAudio: HTMLAudioElement | null = null;
  private currentObjectUrl: string | null = null;
  private isCancelled = false;
  private isPaused = false;
  private activeProvider: AppSettings['ttsProvider'] = 'browser';

  public listBrowserVoices(): SpeechSynthesisVoice[] {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
    const voices = window.speechSynthesis.getVoices();
    // Sort English voices first (UK/US/AU prioritized for Standard Aviation English)
    return [...voices].sort((a, b) => {
      const aEn = a.lang.toLowerCase().startsWith('en') ? 0 : 1;
      const bEn = b.lang.toLowerCase().startsWith('en') ? 0 : 1;
      if (aEn !== bEn) return aEn - bEn;
      return a.name.localeCompare(b.name);
    });
  }

  public pickDefaultEnglishVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
    const preferred = [
      /Google UK English Male/i,
      /Google US English/i,
      /Microsoft George|Microsoft Ryan|Microsoft Guy|Microsoft David/i,
      /Daniel|Samantha|Alex/i,
    ];
    for (const pattern of preferred) {
      const found = voices.find((v) => pattern.test(v.name));
      if (found) return found;
    }
    return voices.find((v) => v.lang.toLowerCase().startsWith('en')) || voices[0] || null;
  }

  public stop(): void {
    this.isCancelled = true;
    this.isPaused = false;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    if (this.currentAudio) {
      this.currentAudio.pause();
      this.currentAudio.currentTime = 0;
      this.currentAudio = null;
    }
  }

  public togglePause(callbacks: TtsPlaybackCallbacks): void {
    if (this.activeProvider === 'browser' && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      if (this.isPaused) {
        window.speechSynthesis.resume();
        this.isPaused = false;
        callbacks.onStatusChange('playing');
      } else {
        window.speechSynthesis.pause();
        this.isPaused = true;
        callbacks.onStatusChange('paused');
      }
      return;
    }

    if (this.currentAudio) {
      if (this.currentAudio.paused) {
        this.currentAudio.play();
        this.isPaused = false;
        callbacks.onStatusChange('playing');
      } else {
        this.currentAudio.pause();
        this.isPaused = true;
        callbacks.onStatusChange('paused');
      }
    }
  }

  public async playChapters(
    chapters: BriefingChapter[],
    startIndex: number,
    settings: AppSettings,
    callbacks: TtsPlaybackCallbacks,
    singleChapterOnly = false
  ): Promise<void> {
    this.stop();
    this.isCancelled = false;
    this.isPaused = false;
    this.activeProvider = settings.ttsProvider;

    const slice = singleChapterOnly
      ? [{ chapter: chapters[startIndex], index: startIndex }]
      : chapters.slice(startIndex).map((chapter, offset) => ({
          chapter,
          index: startIndex + offset,
        }));

    if (slice.length === 0 || !slice[0].chapter) return;

    if (settings.ttsProvider === 'browser') {
      await this.playWithBrowserSpeech(slice, settings, callbacks);
      return;
    }

    await this.playWithCloudAiTts(slice, settings, callbacks);
  }

  private async playWithBrowserSpeech(
    items: { chapter: BriefingChapter; index: number }[],
    settings: AppSettings,
    callbacks: TtsPlaybackCallbacks
  ): Promise<void> {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      callbacks.onStatusChange('error', 'Web Speech API is not supported in this browser.');
      return;
    }

    const voices = this.listBrowserVoices();
    const chosenVoice =
      voices.find((v) => v.name === settings.browserVoiceName) ||
      this.pickDefaultEnglishVoice(voices);

    callbacks.onStatusChange('playing');

    for (const { chapter, index } of items) {
      if (this.isCancelled) break;
      callbacks.onStartChapter(index);

      await new Promise<void>((resolve, reject) => {
        const utter = new SpeechSynthesisUtterance(chapter.spokenText);
        utter.lang = chosenVoice?.lang || 'en-US';
        if (chosenVoice) utter.voice = chosenVoice;
        utter.rate = Math.min(1.6, Math.max(0.7, settings.ttsRate || 1.0));
        utter.pitch = 1.0;

        utter.onend = () => resolve();
        utter.onerror = (ev) => {
          if (this.isCancelled || ev.error === 'interrupted' || ev.error === 'canceled') {
            resolve();
          } else {
            reject(new Error(`Browser TTS error: ${ev.error}`));
          }
        };

        window.speechSynthesis.speak(utter);
      }).catch((err: Error) => {
        if (!this.isCancelled) {
          callbacks.onStatusChange('error', err.message);
        }
      });
    }

    if (!this.isCancelled) {
      callbacks.onStatusChange('idle');
    }
  }

  private async playWithCloudAiTts(
    items: { chapter: BriefingChapter; index: number }[],
    settings: AppSettings,
    callbacks: TtsPlaybackCallbacks
  ): Promise<void> {
    try {
      for (const { chapter, index } of items) {
        if (this.isCancelled) break;
        callbacks.onStartChapter(index);
        callbacks.onStatusChange('loading');

        const audioResult =
          settings.ttsProvider === 'openai'
            ? await requestOpenAITts({
                text: chapter.spokenText,
                apiKey: settings.openaiApiKey,
                model: settings.openaiModel || 'gpt-4o-mini-tts',
                voice: settings.openaiVoice || 'onyx',
                speed: settings.ttsRate || 1.0,
              })
            : await requestElevenLabsTts({
                text: chapter.spokenText,
                apiKey: settings.elevenLabsApiKey,
                voiceId: settings.elevenLabsVoiceId || 'JBFqnCBsd6RMkjVDRZzb',
              });

        if (this.isCancelled) break;

        const blob = base64ToBlob(audioResult.base64, audioResult.mimeType);
        if (this.currentObjectUrl) URL.revokeObjectURL(this.currentObjectUrl);
        this.currentObjectUrl = URL.createObjectURL(blob);
        callbacks.onAudioReady?.(this.currentObjectUrl, `BriefingX-${chapter.id}.mp3`);

        callbacks.onStatusChange('playing');

        await new Promise<void>((resolve, reject) => {
          const audio = new Audio(this.currentObjectUrl!);
          this.currentAudio = audio;
          audio.onended = () => resolve();
          audio.onerror = () => reject(new Error('Failed to decode or play synthesized audio.'));
          audio.play().catch(reject);
        });
      }

      if (!this.isCancelled) {
        callbacks.onStatusChange('idle');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      callbacks.onStatusChange('error', msg);
    }
  }
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const bytes = atob(base64);
  const arr = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) {
    arr[i] = bytes.charCodeAt(i);
  }
  return new Blob([arr], { type: mimeType });
}

export const ttsController = new BriefingTtsController();
