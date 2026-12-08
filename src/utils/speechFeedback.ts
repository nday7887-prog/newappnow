import type { AppLanguage } from '../types/attendance';

const VOICE_STORAGE_KEY = 'attendance_voice_feedback_v1';

export interface VoiceAnnouncementConfig {
  text: string;
  langTag: string;
  rate: number;
}

export interface SpeechVoiceLike {
  lang: string;
  name?: string;
}

let sharedAudioCtx: AudioContext | null = null;
const activeUtterances = new Set<SpeechSynthesisUtterance>();
let voicesPrimed = false;

export function getVoiceAnnouncementConfig(language: AppLanguage): VoiceAnnouncementConfig {
  if (language === 'en') {
    return {
      text: 'Checked in successfully',
      langTag: 'en-US',
      rate: 0.96,
    };
  }
  return {
    text: 'បានចុះឈ្មោះដោយជោគជ័យ',
    langTag: 'km-KH',
    rate: 0.95,
  };
}

export function selectPreferredVoice<T extends SpeechVoiceLike>(
  voices: readonly T[],
  language: AppLanguage
): T | null {
  if (!voices || voices.length === 0) return null;
  const targetPrefix = language === 'en' ? 'en' : 'km';
  const exactTag = language === 'en' ? 'en-us' : 'km-kh';

  const exactMatch = voices.find((v) => v.lang.toLowerCase().replace('_', '-') === exactTag);
  if (exactMatch) return exactMatch;

  const prefixMatch = voices.find((v) =>
    v.lang.toLowerCase().replace('_', '-').startsWith(targetPrefix)
  );
  return prefixMatch || null;
}

export function getStoredVoiceEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const val = window.localStorage.getItem(VOICE_STORAGE_KEY);
    return val === '0' ? false : true;
  } catch {
    return true;
  }
}

export function saveStoredVoiceEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(VOICE_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage errors
  }
}

function getOrCreateAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    const win = window as unknown as {
      AudioContext?: typeof AudioContext;
      webkitAudioContext?: typeof AudioContext;
    };
    const Ctx = win.AudioContext || win.webkitAudioContext;
    if (!Ctx) return null;
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new Ctx();
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

export function primeSpeechVoices(): void {
  if (typeof window === 'undefined' || voicesPrimed) return;
  voicesPrimed = true;
  try {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.getVoices();
      window.speechSynthesis.addEventListener?.('voiceschanged', () => {
        try {
          window.speechSynthesis.getVoices();
        } catch {
          // Ignore
        }
      });
    }
  } catch {
    // Ignore
  }
}

/**
 * Must be called synchronously inside a user tap/submit handler (before any await)
 * so iOS Safari and Android Chrome unlock AudioContext and SpeechSynthesis.
 */
export function prepareAudioFeedback(): void {
  if (typeof window === 'undefined') return;
  primeSpeechVoices();

  const ctx = getOrCreateAudioContext();
  if (ctx) {
    try {
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      // Play a silent 1-sample buffer synchronously to unlock audio output on mobile browsers
      const buffer = ctx.createBuffer(1, 1, 22050);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.start(0);
    } catch {
      // Ignore Web Audio unlock issues
    }
  }

  try {
    if ('speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined') {
      const synth = window.speechSynthesis;
      if (synth.paused) {
        synth.resume();
      }
      synth.getVoices();
    }
  } catch {
    // Ignore speech synthesis unlock issues
  }
}

export async function playSuccessChime(): Promise<void> {
  const ctx = getOrCreateAudioContext();
  if (!ctx) return;

  try {
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    const now = ctx.currentTime + 0.01;
    const notes = [
      { freq: 523.25, start: 0, duration: 0.14 },
      { freq: 659.25, start: 0.1, duration: 0.15 },
      { freq: 783.99, start: 0.2, duration: 0.26 },
    ];

    notes.forEach(({ freq, start, duration }) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + start);

      gain.gain.setValueAtTime(0.0001, now + start);
      gain.gain.exponentialRampToValueAtTime(0.24, now + start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + start + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + start);
      osc.stop(now + start + duration + 0.03);
    });
  } catch {
    // Ignore Web Audio restrictions
  }
}

function speakUtteranceWithFallback(language: AppLanguage, allowFallback: boolean): void {
  if (typeof window === 'undefined') return;
  if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
    return;
  }

  try {
    const synth = window.speechSynthesis;
    if (synth.paused) {
      synth.resume();
    }

    const config = getVoiceAnnouncementConfig(language);
    const voices = synth.getVoices();
    const preferredVoice = selectPreferredVoice(voices, language);

    const utterance = new SpeechSynthesisUtterance(config.text);
    utterance.lang = config.langTag;
    utterance.rate = config.rate;
    utterance.pitch = 1;
    utterance.volume = 1;
    if (preferredVoice) {
      utterance.voice = preferredVoice;
    }

    activeUtterances.add(utterance);

    let started = false;
    let settled = false;
    let watchdogId: number | null = null;

    const cleanup = () => {
      if (watchdogId !== null) {
        window.clearTimeout(watchdogId);
        watchdogId = null;
      }
      activeUtterances.delete(utterance);
    };

    const triggerEnglishFallback = () => {
      if (settled || !allowFallback || language !== 'km') return;
      settled = true;
      cleanup();
      try {
        if (synth.speaking || synth.pending) {
          synth.cancel();
        }
      } catch {
        // Ignore
      }
      window.setTimeout(() => {
        speakUtteranceWithFallback('en', false);
      }, 60);
    };

    utterance.onstart = () => {
      started = true;
      if (watchdogId !== null) {
        window.clearTimeout(watchdogId);
        watchdogId = null;
      }
    };

    utterance.onend = () => {
      settled = true;
      cleanup();
    };

    utterance.onerror = () => {
      if (allowFallback && language === 'km' && !started) {
        triggerEnglishFallback();
      } else {
        settled = true;
        cleanup();
      }
    };

    // On devices where Khmer voice isn't installed and Android silently ignores km-KH without firing onerror,
    // fall back to English voice confirmation after 500ms if playback hasn't started.
    if (allowFallback && language === 'km' && voices.length > 0 && !preferredVoice) {
      watchdogId = window.setTimeout(() => {
        if (!started && !settled) {
          triggerEnglishFallback();
        }
      }, 500);
    }

    const hadQueuedSpeech = synth.speaking || synth.pending;
    if (hadQueuedSpeech) {
      synth.cancel();
      window.setTimeout(() => {
        synth.speak(utterance);
      }, 60);
    } else {
      synth.speak(utterance);
    }
  } catch {
    // Ignore speech synthesis errors in restricted environments
  }
}

export function announceRegistrationSuccess(language: AppLanguage): void {
  void playSuccessChime();
  speakUtteranceWithFallback(language, true);
}
