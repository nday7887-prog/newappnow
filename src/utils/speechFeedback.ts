import type { AppLanguage } from '../types/attendance';
import { CHECKIN_EN_MP3_BASE64, CHECKIN_KM_MP3_BASE64 } from './voiceClipsData';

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
const decodedAudioBuffers: Partial<Record<AppLanguage, AudioBuffer>> = {};
const decodedBufferPromises: Partial<Record<AppLanguage, Promise<AudioBuffer | null>>> = {};
const decodedCountBuffers = new Map<string, AudioBuffer>();
const decodedCountPromises = new Map<string, Promise<AudioBuffer | null>>();
let voicesPrimed = false;

export function getCountAudioClipUrl(clipKey: string): string {
  const metaEnv =
    typeof import.meta !== 'undefined'
      ? (import.meta as unknown as { env?: { BASE_URL?: string } }).env
      : undefined;
  const rawBase = metaEnv?.BASE_URL || './';
  const normalizedBase = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
  return `${normalizedBase}audio/count/${clipKey}.mp3`;
}

export function getAdminCountAnnouncementConfig(
  count: number,
  language: AppLanguage
): VoiceAnnouncementConfig {
  const safeCount = Math.max(0, Math.floor(Number.isFinite(count) ? count : 0));
  if (language === 'en') {
    const noun = safeCount === 1 ? 'participant' : 'participants';
    return {
      text: `Total registered ${safeCount} ${noun}`,
      langTag: 'en-US',
      rate: 0.96,
    };
  }
  return {
    text: `បានចុះឈ្មោះចំនួន ${safeCount} នាក់`,
    langTag: 'km-KH',
    rate: 0.95,
  };
}

function decomposeNumberClipsKm(n: number): string[] {
  if (n <= 0) return ['km_0'];
  const clips: string[] = [];
  let rem = n;
  if (rem >= 1000) {
    const thousands = Math.floor(rem / 1000);
    if (thousands > 0 && thousands <= 9) {
      clips.push(`km_${thousands}`, 'km_1000');
    } else if (thousands >= 10) {
      clips.push(...decomposeNumberClipsKm(thousands), 'km_1000');
    }
    rem %= 1000;
  }
  if (rem >= 100) {
    const hundreds = Math.floor(rem / 100);
    clips.push(`km_${hundreds}`, 'km_100');
    rem %= 100;
  }
  if (rem >= 10) {
    const tens = Math.floor(rem / 10) * 10;
    clips.push(`km_${tens}`);
    rem %= 10;
  }
  if (rem > 0) {
    clips.push(`km_${rem}`);
  }
  return clips;
}

function decomposeNumberClipsEn(n: number): string[] {
  if (n <= 0) return ['en_0'];
  const clips: string[] = [];
  let rem = n;
  if (rem >= 1000) {
    const thousands = Math.floor(rem / 1000);
    if (thousands > 0 && thousands <= 19) {
      clips.push(`en_${thousands}`, 'en_1000');
    } else {
      clips.push(...decomposeNumberClipsEn(thousands), 'en_1000');
    }
    rem %= 1000;
  }
  if (rem >= 100) {
    const hundreds = Math.floor(rem / 100);
    clips.push(`en_${hundreds}`, 'en_100');
    rem %= 100;
  }
  if (rem >= 20) {
    const tens = Math.floor(rem / 10) * 10;
    clips.push(`en_${tens}`);
    rem %= 10;
  } else if (rem > 0) {
    clips.push(`en_${rem}`);
    rem = 0;
  }
  if (rem > 0) {
    clips.push(`en_${rem}`);
  }
  return clips;
}

export const FULL_KM_COUNT_MAX = 100;
export const FULL_EN_COUNT_MAX = 60;

export function getFullCountAudioClipKey(
  count: number,
  language: AppLanguage
): string | null {
  const safeCount = Math.floor(Number.isFinite(count) ? count : -1);
  if (safeCount < 0) return null;
  if (language === 'en') {
    return safeCount <= FULL_EN_COUNT_MAX ? `en_full_${safeCount}` : null;
  }
  return safeCount <= FULL_KM_COUNT_MAX ? `km_full_${safeCount}` : null;
}

export function buildCountAudioClipKeys(count: number, language: AppLanguage): string[] {
  const safeCount = Math.max(0, Math.min(9999, Math.floor(Number.isFinite(count) ? count : 0)));
  if (language === 'en') {
    const suffix = safeCount === 1 ? 'en_suffix_one' : 'en_suffix_many';
    return ['en_prefix', ...decomposeNumberClipsEn(safeCount), suffix];
  }
  return ['km_prefix', ...decomposeNumberClipsKm(safeCount), 'km_suffix'];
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

export function getEmbeddedVoiceBase64(language: AppLanguage): string {
  return language === 'en' ? CHECKIN_EN_MP3_BASE64 : CHECKIN_KM_MP3_BASE64;
}

function base64ToArrayBuffer(base64: string): ArrayBuffer | null {
  try {
    if (typeof atob === 'function') {
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      return bytes.buffer;
    }
    if (typeof Buffer !== 'undefined') {
      const buf = Buffer.from(base64, 'base64');
      return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    }
    return null;
  } catch {
    return null;
  }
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

export function resolveEffectiveVoiceEnabled(params: {
  allowVoiceFeedback: boolean;
  lockVoiceOn?: boolean;
  preferredEnabled?: boolean;
}): boolean {
  if (!params.allowVoiceFeedback) return false;
  if (params.lockVoiceOn) return true;
  return params.preferredEnabled ?? true;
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

function decodeAudioBufferCompat(
  ctx: AudioContext,
  arrayBuffer: ArrayBuffer
): Promise<AudioBuffer | null> {
  return new Promise((resolve) => {
    try {
      const copy = arrayBuffer.slice(0);
      const maybePromise = ctx.decodeAudioData(
        copy,
        (decoded) => resolve(decoded),
        () => resolve(null)
      );
      if (maybePromise && typeof maybePromise.then === 'function') {
        maybePromise.then(resolve).catch(() => resolve(null));
      }
    } catch {
      resolve(null);
    }
  });
}

function getDecodedVoiceBuffer(
  language: AppLanguage,
  ctx: AudioContext
): Promise<AudioBuffer | null> {
  const cached = decodedAudioBuffers[language];
  if (cached) return Promise.resolve(cached);

  const inFlight = decodedBufferPromises[language];
  if (inFlight) return inFlight;

  const bytes = base64ToArrayBuffer(getEmbeddedVoiceBase64(language));
  if (!bytes || typeof ctx.decodeAudioData !== 'function') {
    return Promise.resolve(null);
  }

  const promise = decodeAudioBufferCompat(ctx, bytes).then((decoded) => {
    if (decoded) {
      decodedAudioBuffers[language] = decoded;
    } else {
      delete decodedBufferPromises[language];
    }
    return decoded;
  });

  decodedBufferPromises[language] = promise;
  return promise;
}

function getDecodedCountClipBuffer(
  clipKey: string,
  ctx: AudioContext
): Promise<AudioBuffer | null> {
  const cached = decodedCountBuffers.get(clipKey);
  if (cached) return Promise.resolve(cached);

  const inFlight = decodedCountPromises.get(clipKey);
  if (inFlight) return inFlight;

  const url = getCountAudioClipUrl(clipKey);
  if (typeof fetch !== 'function' || typeof ctx.decodeAudioData !== 'function') {
    return Promise.resolve(null);
  }

  const promise = fetch(url)
    .then((res) => {
      if (!res.ok) return null;
      return res.arrayBuffer();
    })
    .then((bytes) => {
      if (!bytes) return null;
      return decodeAudioBufferCompat(ctx, bytes);
    })
    .then((decoded) => {
      if (decoded) {
        decodedCountBuffers.set(clipKey, decoded);
      } else {
        decodedCountPromises.delete(clipKey);
      }
      return decoded;
    })
    .catch(() => {
      decodedCountPromises.delete(clipKey);
      return null;
    });

  decodedCountPromises.set(clipKey, promise);
  return promise;
}

export function primeCountVoiceClips(language: AppLanguage): void {
  if (typeof window === 'undefined') return;
  const ctx = getOrCreateAudioContext();
  if (!ctx) return;
  const baseKeys =
    language === 'en'
      ? ['en_full_1', 'en_prefix', 'en_suffix_one', 'en_suffix_many']
      : ['km_full_1', 'km_prefix', 'km_suffix'];
  baseKeys.forEach((key) => {
    void getDecodedCountClipBuffer(key, ctx);
  });
}

export function primeSpeechVoices(language?: AppLanguage): void {
  if (typeof window === 'undefined') return;
  const ctx = getOrCreateAudioContext();
  if (ctx) {
    void getDecodedVoiceBuffer(language || 'km', ctx);
    void getDecodedVoiceBuffer(language === 'en' ? 'km' : 'en', ctx);
    primeCountVoiceClips(language || 'km');
  }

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
 * so iOS Safari and Android Chrome unlock AudioContext and decode the voice clip.
 */
export function prepareAudioFeedback(language?: AppLanguage): void {
  if (typeof window === 'undefined') return;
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
    void getDecodedVoiceBuffer(language || 'km', ctx);
  }

  primeSpeechVoices(language);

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

function getOutputStage(ctx: AudioContext): AudioNode {
  if (typeof ctx.createDynamicsCompressor === 'function') {
    try {
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-12, ctx.currentTime);
      compressor.knee.setValueAtTime(10, ctx.currentTime);
      compressor.ratio.setValueAtTime(6, ctx.currentTime);
      compressor.attack.setValueAtTime(0.003, ctx.currentTime);
      compressor.release.setValueAtTime(0.15, ctx.currentTime);
      compressor.connect(ctx.destination);
      return compressor;
    } catch {
      return ctx.destination;
    }
  }
  return ctx.destination;
}

function scheduleChimeOnContext(ctx: AudioContext): number {
  const startBase = ctx.currentTime + 0.01;
  const output = getOutputStage(ctx);
  const notes = [
    { freq: 523.25, start: 0, duration: 0.11 },
    { freq: 659.25, start: 0.08, duration: 0.12 },
    { freq: 783.99, start: 0.16, duration: 0.2 },
  ];

  notes.forEach(({ freq, start, duration }) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, startBase + start);

    gain.gain.setValueAtTime(0.0001, startBase + start);
    gain.gain.exponentialRampToValueAtTime(0.42, startBase + start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, startBase + start + duration);

    osc.connect(gain);
    gain.connect(output);
    osc.start(startBase + start);
    osc.stop(startBase + start + duration + 0.03);
  });

  return startBase + 0.34;
}

function startBufferOnContext(
  ctx: AudioContext,
  buffer: AudioBuffer,
  startAtTime: number
): boolean {
  try {
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    // Guest clips are pre-normalized to ~-10.8 dB; keep slight warmth without over-compressing
    gain.gain.value = 1.12;
    source.connect(gain);
    gain.connect(getOutputStage(ctx));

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

async function playVoiceClipViaHtmlAudio(language: AppLanguage): Promise<boolean> {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return false;
  try {
    const dataUri = `data:audio/mp3;base64,${getEmbeddedVoiceBase64(language)}`;
    const audio = new Audio(dataUri);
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

      const cachedBuffer = decodedAudioBuffers[language];
      if (cachedBuffer && startBufferOnContext(ctx, cachedBuffer, voiceStartTime)) {
        return;
      }

      const decoded = await getDecodedVoiceBuffer(language, ctx);
      if (decoded && startBufferOnContext(ctx, decoded, voiceStartTime)) {
        return;
      }
    }

    const playedHtml = await playVoiceClipViaHtmlAudio(language);
    if (playedHtml) return;

    speakUtteranceWithFallback(language, true);
  })();
}

function speakCustomUtterance(config: VoiceAnnouncementConfig, fallbackText?: string): void {
  if (typeof window === 'undefined') return;
  if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
    return;
  }
  try {
    const synth = window.speechSynthesis;
    if (synth.paused) {
      synth.resume();
    }
    const language: AppLanguage = config.langTag.startsWith('en') ? 'en' : 'km';
    const preferredVoice = selectPreferredVoice(synth.getVoices(), language);
    if (!preferredVoice && language === 'km' && fallbackText) {
      const fallbackUtterance = new SpeechSynthesisUtterance(fallbackText);
      fallbackUtterance.lang = 'en-US';
      fallbackUtterance.rate = 0.96;
      fallbackUtterance.volume = 1;
      const enVoice = selectPreferredVoice(synth.getVoices(), 'en');
      if (enVoice) fallbackUtterance.voice = enVoice;
      synth.cancel();
      synth.speak(fallbackUtterance);
      return;
    }

    const utterance = new SpeechSynthesisUtterance(config.text);
    utterance.lang = config.langTag;
    utterance.rate = config.rate;
    utterance.volume = 1;
    if (preferredVoice) utterance.voice = preferredVoice;
    activeUtterances.add(utterance);
    utterance.onend = () => activeUtterances.delete(utterance);
    utterance.onerror = () => activeUtterances.delete(utterance);
    if (synth.speaking || synth.pending) {
      synth.cancel();
      window.setTimeout(() => synth.speak(utterance), 60);
    } else {
      synth.speak(utterance);
    }
  } catch {
    // Ignore speech synthesis errors
  }
}

/**
 * Announces the current total registered participant count for Admin accounts:
 * Khmer: "បានចុះឈ្មោះចំនួន [N] នាក់"
 * English: "Total registered [N] participant(s)"
 * Prefers single continuous studio-normalized sentence clips for smooth, natural prosody
 * matching the guest check-in voice, then falls back smoothly to normalized word clips.
 */
export function announceRegisteredCount(count: number, language: AppLanguage): void {
  const safeCount = Math.max(0, Math.floor(Number.isFinite(count) ? count : 0));
  const fullKey = getFullCountAudioClipKey(safeCount, language);
  const clipKeys = buildCountAudioClipKeys(safeCount, language);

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

      // 1. Preferred: play whole natural single-sentence clip (zero seams, identical warmth)
      if (fullKey) {
        const fullBuffer = await getDecodedCountClipBuffer(fullKey, ctx);
        if (fullBuffer) {
          const started = startBufferOnContext(ctx, fullBuffer, voiceStartTime);
          // Warm the next count clip quietly so the next arrival plays with zero delay
          const nextKey = getFullCountAudioClipKey(safeCount + 1, language);
          if (nextKey) {
            void getDecodedCountClipBuffer(nextKey, ctx);
          }
          if (started) return;
        }
      }

      // 2. Fallback for counts > 100 (KM) / > 60 (EN): loudness-normalized clips with smooth micro-fades
      const buffers = await Promise.all(
        clipKeys.map((key) => getDecodedCountClipBuffer(key, ctx))
      );

      if (buffers.every((b): b is AudioBuffer => b !== null) && buffers.length > 0) {
        const output = getOutputStage(ctx);
        let cursorTime = Math.max(ctx.currentTime + 0.02, voiceStartTime);
        for (const buffer of buffers) {
          try {
            const source = ctx.createBufferSource();
            source.buffer = buffer;
            const gain = ctx.createGain();
            const fade = Math.min(0.012, buffer.duration * 0.15);
            const endAt = cursorTime + buffer.duration;
            gain.gain.setValueAtTime(0.001, cursorTime);
            gain.gain.linearRampToValueAtTime(1.08, cursorTime + fade);
            gain.gain.setValueAtTime(1.08, Math.max(cursorTime + fade, endAt - fade));
            gain.gain.linearRampToValueAtTime(0.001, endAt);
            source.connect(gain);
            gain.connect(output);
            activeBufferSources.add(source);
            source.onended = () => {
              activeBufferSources.delete(source);
            };
            source.start(cursorTime);
            cursorTime += Math.max(0.05, buffer.duration + 0.015);
          } catch {
            // Skip failed node
          }
        }
        return;
      }
    }

    // 3. Final fallback to speechSynthesis if audio clips cannot be decoded
    const kmConfig = getAdminCountAnnouncementConfig(safeCount, language);
    const enConfig = getAdminCountAnnouncementConfig(safeCount, 'en');
    speakCustomUtterance(kmConfig, enConfig.text);
  })();
}
