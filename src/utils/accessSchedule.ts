import { useEffect, useState } from 'react';
import type { AppLanguage } from '../types/attendance';
import { KHMER_MONTHS, ENGLISH_MONTHS, toKhmerDigits } from './attendanceLogic';

export type AccessPhase = 'open' | 'before_open' | 'after_close' | 'manual_closed';

export const MAX_EPOCH_MS = 4102444800000;

export interface AccessScheduleInput {
  enabled: boolean;
  openAtMs?: number;
  closeAtMs?: number;
  nowMs: number;
}

export interface AccessScheduleEvaluation {
  phase: AccessPhase;
  isOpen: boolean;
  hasSchedule: boolean;
  openAtMs: number;
  closeAtMs: number;
  nextChangeAtMs: number | null;
  remainingMs: number;
}

export interface CountdownParts {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  formatted: string;
}

export function normalizeScheduleMs(value?: number | null): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return 0;
  }
  return Math.min(Math.floor(value), MAX_EPOCH_MS);
}

export function evaluateAccessSchedule(input: AccessScheduleInput): AccessScheduleEvaluation {
  const openAtMs = normalizeScheduleMs(input.openAtMs);
  const closeAtMs = normalizeScheduleMs(input.closeAtMs);
  const hasSchedule = openAtMs > 0 || closeAtMs > 0;
  const now = Number.isFinite(input.nowMs) ? input.nowMs : Date.now();

  if (!input.enabled) {
    return {
      phase: 'manual_closed',
      isOpen: false,
      hasSchedule,
      openAtMs,
      closeAtMs,
      nextChangeAtMs: null,
      remainingMs: 0,
    };
  }

  if (openAtMs > 0 && now < openAtMs) {
    return {
      phase: 'before_open',
      isOpen: false,
      hasSchedule: true,
      openAtMs,
      closeAtMs,
      nextChangeAtMs: openAtMs,
      remainingMs: Math.max(0, openAtMs - now),
    };
  }

  if (closeAtMs > 0 && now > closeAtMs) {
    return {
      phase: 'after_close',
      isOpen: false,
      hasSchedule: true,
      openAtMs,
      closeAtMs,
      nextChangeAtMs: null,
      remainingMs: 0,
    };
  }

  const remainingMs = closeAtMs > 0 ? Math.max(0, closeAtMs - now) : 0;
  return {
    phase: 'open',
    isOpen: true,
    hasSchedule,
    openAtMs,
    closeAtMs,
    nextChangeAtMs: closeAtMs > 0 ? closeAtMs : null,
    remainingMs,
  };
}

export function formatCountdownParts(
  remainingMs: number,
  language: AppLanguage = 'km'
): CountdownParts {
  const safeMs = Math.max(0, Number.isFinite(remainingMs) ? remainingMs : 0);
  const totalSeconds = Math.ceil(safeMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const pad = (n: number) => String(n).padStart(2, '0');
  const rawHms = `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  const raw = days > 0 ? `${days}d ${rawHms}` : rawHms;

  const formatted =
    language === 'km'
      ? days > 0
        ? `${toKhmerDigits(days)} ថ្ងៃ ${toKhmerDigits(rawHms)}`
        : toKhmerDigits(rawHms)
      : raw;

  return { days, hours, minutes, seconds, formatted };
}

export function formatScheduleDateTime(ms: number, language: AppLanguage = 'km'): string {
  const safeMs = normalizeScheduleMs(ms);
  if (safeMs <= 0) return '';
  const date = new Date(safeMs);
  const day = date.getDate();
  const monthIdx = date.getMonth();
  const year = date.getFullYear();
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');

  if (language === 'en') {
    const monthName = ENGLISH_MONTHS[monthIdx] || '';
    return `${monthName} ${day}, ${year} at ${hours}:${minutes}`;
  }

  const khMonth = KHMER_MONTHS[monthIdx] || '';
  return `ថ្ងៃទី${toKhmerDigits(day)} ខែ${khMonth} ឆ្នាំ${toKhmerDigits(year)} ម៉ោង ${toKhmerDigits(hours)}:${toKhmerDigits(minutes)}`;
}

export function msToDateTimeLocalInput(ms?: number | null): string {
  const safeMs = normalizeScheduleMs(ms);
  if (safeMs <= 0) return '';
  const d = new Date(safeMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function dateTimeLocalInputToMs(value: string): number {
  const trimmed = (value || '').trim();
  if (!trimmed) return 0;
  const parsed = Date.parse(trimmed);
  if (!Number.isFinite(parsed) || parsed <= 0) return 0;
  return Math.min(Math.floor(parsed), MAX_EPOCH_MS);
}

export function validateScheduleWindow(
  openAtMs: number,
  closeAtMs: number
): { valid: boolean; reason?: 'close_before_open' } {
  const open = normalizeScheduleMs(openAtMs);
  const close = normalizeScheduleMs(closeAtMs);
  if (open > 0 && close > 0 && close <= open) {
    return { valid: false, reason: 'close_before_open' };
  }
  return { valid: true };
}

export function useNowTick(active: boolean): number {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!active) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => {
      window.clearInterval(id);
    };
  }, [active]);

  return nowMs;
}
