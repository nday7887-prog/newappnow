import { fromGregorian } from '@thyrith/momentkh/dist/momentkh.js';
import type { AppLanguage } from '../types/attendance';
import { ENGLISH_MONTHS, KHMER_MONTHS, toKhmerDigits } from './attendanceLogic';

const KHMER_DIGITS = ['០', '១', '២', '៣', '៤', '៥', '៦', '៧', '៨', '៩'] as const;

function toAsciiDigits(value: string): string {
  return value.replace(/[០-៩]/g, (ch) => {
    const idx = KHMER_DIGITS.indexOf(ch as (typeof KHMER_DIGITS)[number]);
    return idx >= 0 ? String(idx) : ch;
  });
}

export interface ParsedSolarDate {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  prefix: string; // e.g. "ភ្នំពេញ" before comma if present
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (year < 1900 || year > 2200 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

/**
 * Parse a solar date from an ISO string (YYYY-MM-DD), Khmer text
 * (e.g. "ភ្នំពេញ, ត្រូវនឹងថ្ងៃទី២៨ ខែធ្នូ ឆ្នាំ២០២៦"), or English text
 * (e.g. "Phnom Penh, December 28, 2026" / "Date: 28/12/2026").
 */
export function parseSolarDateInput(raw: string): ParsedSolarDate | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;

  // Separate optional location prefix before the first comma if followed by a date phrase
  let prefix = '';
  let candidate = trimmed;
  const commaIdx = trimmed.indexOf(',');
  if (commaIdx > 0 && commaIdx < 80) {
    const before = trimmed.slice(0, commaIdx).trim();
    const after = trimmed.slice(commaIdx + 1).trim();
    if (
      after &&
      !/^[a-zA-Z]+\s+\d{1,2}$/.test(before) // Do not split "December 28, 2026"
    ) {
      prefix = before;
      candidate = after;
    }
  }

  // 1. ISO format YYYY-MM-DD
  const isoMatch = candidate.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    if (isValidCalendarDate(year, month, day)) {
      return { year, month, day, prefix };
    }
  }

  // 2. Khmer solar date: ថ្ងៃទី... ខែ... ឆ្នាំ...
  const asciiCandidate = toAsciiDigits(candidate);
  const kmMatch = asciiCandidate.match(
    /ថ្ងៃ(?:ទី)?\s*(\d{1,2})\s+ខែ\s*([^\s,]+)\s+ឆ្នាំ\s*(\d{4})/
  );
  if (kmMatch) {
    const day = Number(kmMatch[1]);
    const monthName = kmMatch[2].trim();
    const year = Number(kmMatch[3]);
    const monthIdx = KHMER_MONTHS.indexOf(monthName as (typeof KHMER_MONTHS)[number]);
    if (monthIdx >= 0 && isValidCalendarDate(year, monthIdx + 1, day)) {
      return { year, month: monthIdx + 1, day, prefix };
    }
  }

  // 3. English Month Day, Year (e.g., "December 28, 2026")
  const enMatch = candidate.match(
    /\b([A-Za-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/
  );
  if (enMatch) {
    const monthIdx = ENGLISH_MONTHS.findIndex(
      (m) => m.toLowerCase() === enMatch[1].toLowerCase()
    );
    const day = Number(enMatch[2]);
    const year = Number(enMatch[3]);
    if (monthIdx >= 0 && isValidCalendarDate(year, monthIdx + 1, day)) {
      return { year, month: monthIdx + 1, day, prefix };
    }
  }

  // 4. Slash format DD/MM/YYYY
  const slashMatch = asciiCandidate.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/);
  if (slashMatch) {
    const day = Number(slashMatch[1]);
    const month = Number(slashMatch[2]);
    const year = Number(slashMatch[3]);
    if (isValidCalendarDate(year, month, day)) {
      return { year, month, day, prefix };
    }
  }

  return null;
}

export function toIsoDateString(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function extractSolarIsoDate(rawSolarText: string): string {
  const parsed = parseSolarDateInput(rawSolarText);
  if (!parsed) return '';
  return toIsoDateString(parsed.year, parsed.month, parsed.day);
}

/**
 * Compute official Cambodian Chhankitek lunar date line from Gregorian date components.
 * Example: "ថ្ងៃចន្ទ ៤រោច ខែមិគសិរ ឆ្នាំមមី អដ្ឋស័ក ព.ស.២៥៧០"
 */
export function formatKhmerLunarDate(year: number, month: number, day: number): string {
  if (!isValidCalendarDate(year, month, day)) return '';
  const result = fromGregorian(year, month, day);
  const k = result.khmer;
  return `ថ្ងៃ${k.dayOfWeekName} ${toKhmerDigits(k.day)}${k.moonPhaseName} ខែ${k.monthName} ឆ្នាំ${k.animalYearName} ${k.sakName} ព.ស.${toKhmerDigits(k.beYear)}`;
}

/**
 * Format solar date line for the official report footer, preserving any location prefix.
 */
export function formatOfficialSolarDate(
  year: number,
  month: number,
  day: number,
  options?: { language?: AppLanguage; existingSolarText?: string }
): string {
  if (!isValidCalendarDate(year, month, day)) return '';
  const language = options?.language === 'en' ? 'en' : 'km';
  const existingParsed = options?.existingSolarText
    ? parseSolarDateInput(options.existingSolarText)
    : null;
  const prefix = existingParsed?.prefix || '';

  if (language === 'en') {
    const monthName = ENGLISH_MONTHS[month - 1] || '';
    const dateBody = `${monthName} ${day}, ${year}`;
    return prefix ? `${prefix}, ${dateBody}` : `Date: ${dateBody}`;
  }

  const khMonth = KHMER_MONTHS[month - 1] || '';
  const dateBody = `ថ្ងៃទី${toKhmerDigits(day)} ខែ${khMonth} ឆ្នាំ${toKhmerDigits(year)}`;
  const effectivePrefix = prefix || '...............';
  return `${effectivePrefix}, ត្រូវនឹង${dateBody}`;
}

/**
 * Auto-compute Khmer lunar date directly from a solar date text field.
 * Returns empty string if no recognizable solar date is found yet.
 */
export function computeLunarDateFromSolarText(rawSolarText: string): string {
  const parsed = parseSolarDateInput(rawSolarText);
  if (!parsed) return '';
  return formatKhmerLunarDate(parsed.year, parsed.month, parsed.day);
}
