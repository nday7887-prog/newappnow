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

  const exactMatch = voices.find((v) => v.lang.toLowerCase() === exactTag);
  if (exactMatch) return exactMatch;

  const prefixMatch = voices.find((v) => v.lang.toLowerCase().startsWith(targetPrefix));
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

export function playSuccessChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const win = window as unknown as {
      AudioContext?: typeof AudioContext;
      webkitAudioContext?: typeof AudioContext;
    };
    const Ctx = win.AudioContext || win.webkitAudioContext;
    if (!Ctx) return;

    const ctx = new Ctx();
    const now = ctx.currentTime;

    const notes = [
      { freq: 523.25, start: 0, duration: 0.14 },
      { freq: 659.25, start: 0.11, duration: 0.22 },
    ];

    notes.forEach(({ freq, start, duration }) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + start);

      gain.gain.setValueAtTime(0.0001, now + start);
      gain.gain.exponentialRampToValueAtTime(0.08, now + start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + start + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + start);
      osc.stop(now + start + duration + 0.02);
    });

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 600);
  } catch {
    // Ignore Web Audio restrictions
  }
}

export function announceRegistrationSuccess(language: AppLanguage): void {
  playSuccessChime();
  if (typeof window === 'undefined') return;

  try {
    if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
      return;
    }

    const config = getVoiceAnnouncementConfig(language);
    const synth = window.speechSynthesis;
    synth.cancel();

    const utterance = new SpeechSynthesisUtterance(config.text);
    utterance.lang = config.langTag;
    utterance.rate = config.rate;
    utterance.pitch = 1;
    utterance.volume = 1;

    const voices = synth.getVoices();
    const preferredVoice = selectPreferredVoice(voices, language);
    if (preferredVoice) {
      utterance.voice = preferredVoice;
    }

    synth.speak(utterance);
  } catch {
    // Ignore speech synthesis errors in restricted environments
  }
}
