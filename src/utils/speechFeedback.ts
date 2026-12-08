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
const activeBufferSources = new Set<AudioBufferSourceNode>();
const rawAudioPromises: Partial<Record<AppLanguage, Promise<ArrayBuffer | null>>> = {};
const decodedAudioBuffers: Partial<Record<AppLanguage, AudioBuffer>> = {};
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

export function getVoiceClipUrl(language: AppLanguage): string {
  const fileName = language === 'en' ? 'checkin-en.mp3' : 'checkin-km.mp3';
  const metaEnv =
    typeof import.meta !== 'undefined'
      ? (import.meta as unknown as { env?: { BASE_URL?: string } }).env
      : undefined;
  const rawBase = metaEnv?.BASE_URL || './';
  const normalizedBase = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
  return `${normalizedBase}audio/${fileName}`;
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

function fetchVoiceClipBytes(language: AppLanguage): Promise<ArrayBuffer | null> {
  if (typeof window === 'undefined' || typeof fetch !== 'function') {
    return Promise.resolve(null);
  }
  const existing = rawAudioPromises[language];
  if (existing) return existing;

  const url = getVoiceClipUrl(language);
  const promise = fetch(url)
    .then((res) => (res.ok ? res.arrayBuffer() : null))
    .catch(() => null);
  rawAudioPromises[language] = promise;
  return promise;
}

async function getDecodedVoiceBuffer(
  language: AppLanguage,
  ctx: AudioContext
): Promise<AudioBuffer | null> {
  const cached = decodedAudioBuffers[language];
  if (cached) return cached;

  const bytes = await fetchVoiceClipBytes(language);
  if (!bytes || typeof ctx.decodeAudioData !== 'function') {
    return null;
  }

  try {
    // Pass a copy so multiple decodes never fail on a detached ArrayBuffer
    const decoded = await ctx.decodeAudioData(bytes.slice(0));
    decodedAudioBuffers[language] = decoded;
    return decoded;
  } catch {
    return null;
  }
}

export function primeSpeechVoices(language?: AppLanguage): void {
  if (typeof window === 'undefined') return;
  void fetchVoiceClipBytes(language || 'km');
  void fetchVoiceClipBytes(language === 'km' ? 'en' : 'en');

  if (voicesPrimed) return;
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
 * so iOS Safari and Android Chrome unlock AudioContext and preload the voice clip.
 */
export function prepareAudioFeedback(language?: AppLanguage): void {
  if (typeof window === 'undefined') return;
  primeSpeechVoices(language);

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
    if (language) {
      void getDecodedVoiceBuffer(language, ctx);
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

function scheduleChimeOnContext(ctx: AudioContext): number {
  const startBase = ctx.currentTime + 0.01;
  const notes = [
    { freq: 523.25, start: 0, duration: 0.12 },
    { freq: 659.25, start: 0.09, duration: 0.13 },
    { freq: 783.99, start: 0.18, duration: 0.22 },
  ];

  notes.forEach(({ freq, start, duration }) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, startBase + start);

    gain.gain.setValueAtTime(0.0001, startBase + start);
    gain.gain.exponentialRampToValueAtTime(0.2, startBase + start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, startBase + start + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startBase + start);
    osc.stop(startBase + start + duration + 0.03);
  });

  return startBase + 0.36;
}

export async function playSuccessChime(): Promise<void> {
  const ctx = getOrCreateAudioContext();
  if (!ctx) return;

  try {
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    scheduleChimeOnContext(ctx);
  } catch {
    // Ignore Web Audio restrictions
  }
}

async function playVoiceClipViaWebAudio(
  language: AppLanguage,
  ctx: AudioContext,
  startAtTime: number
): Promise<boolean> {
  try {
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    const buffer = await getDecodedVoiceBuffer(language, ctx);
    if (!buffer) return false;

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = 1.25;
    source.connect(gain);
    gain.connect(ctx.destination);

    activeBufferSources.add(source);
    source.onended = () => {
      activeBufferSources.delete(source);
    };

    const when = Math.max(ctx.currentTime + 0.02, startAtTime);
    source.start(when);
    return true;
  } catch {
    return false;
  }
}

async function playVoiceClipViaHtmlAudio(language: AppLanguage): Promise<boolean> {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return false;
  try {
    const audio = new Audio(getVoiceClipUrl(language));
    audio.volume = 1;
    await audio.play();
    return true;
  } catch {
    return false;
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

    if (allowFallback && language === 'km' && !preferredVoice) {
      watchdogId = window.setTimeout(
        () => {
          if (!started && !settled) {
            triggerEnglishFallback();
          }
        },
        voices.length > 0 ? 500 : 700
      );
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
  void (async () => {
    const ctx = getOrCreateAudioContext();
    let voiceStartTime = 0;

    if (ctx) {
      try {
        if (ctx.state === 'suspended') {
          await ctx.resume();
        }
        voiceStartTime = scheduleChimeOnContext(ctx);
      } catch {
        // Ignore chime error
      }

      const playedBuffer = await playVoiceClipViaWebAudio(language, ctx, voiceStartTime);
      if (playedBuffer) return;
    }

    const playedHtml = await playVoiceClipViaHtmlAudio(language);
    if (playedHtml) return;

    speakUtteranceWithFallback(language, true);
  })();
}
