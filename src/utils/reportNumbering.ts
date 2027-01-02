import { toKhmerDigits } from './attendanceLogic';

export interface ReportNumberingConfig {
  autoEnabled: boolean;
  prefix: string;
  suffix: string;
  nextNumber: number;
  padLength: number;
  useKhmerDigits: boolean;
  includeYear: boolean;
}

const STORAGE_PREFIX = 'khmer_attendance_report_num_v1_';

function normalizeScope(scopeUid?: string | null): string {
  const clean = (scopeUid || 'guest').trim();
  return clean.replace(/[^a-zA-Z0-9_-]/g, '_') || 'guest';
}

function getStorageKey(scopeUid?: string | null): string {
  return `${STORAGE_PREFIX}${normalizeScope(scopeUid)}`;
}

export function getDefaultReportNumberingConfig(): ReportNumberingConfig {
  return {
    autoEnabled: false,
    prefix: 'លេខ ',
    suffix: ' របក',
    nextNumber: 1,
    padLength: 3,
    useKhmerDigits: true,
    includeYear: true,
  };
}

export function sanitizeReportNumberingConfig(raw: unknown): ReportNumberingConfig {
  const defaults = getDefaultReportNumberingConfig();
  if (!raw || typeof raw !== 'object') return defaults;
  const obj = raw as Record<string, unknown>;
  const nextNumRaw = Number(obj.nextNumber);
  const padRaw = Number(obj.padLength);
  return {
    autoEnabled: Boolean(obj.autoEnabled),
    prefix: typeof obj.prefix === 'string' ? obj.prefix.slice(0, 40) : defaults.prefix,
    suffix: typeof obj.suffix === 'string' ? obj.suffix.slice(0, 40) : defaults.suffix,
    nextNumber:
      Number.isFinite(nextNumRaw) && nextNumRaw >= 1
        ? Math.min(Math.floor(nextNumRaw), 999999)
        : defaults.nextNumber,
    padLength:
      Number.isFinite(padRaw) && padRaw >= 1
        ? Math.min(Math.floor(padRaw), 6)
        : defaults.padLength,
    useKhmerDigits:
      typeof obj.useKhmerDigits === 'boolean' ? obj.useKhmerDigits : defaults.useKhmerDigits,
    includeYear: typeof obj.includeYear === 'boolean' ? obj.includeYear : defaults.includeYear,
  };
}

export function loadReportNumberingConfig(scopeUid?: string | null): ReportNumberingConfig {
  if (typeof window === 'undefined' || !window.localStorage) {
    return getDefaultReportNumberingConfig();
  }
  try {
    const raw = window.localStorage.getItem(getStorageKey(scopeUid));
    if (!raw) return getDefaultReportNumberingConfig();
    return sanitizeReportNumberingConfig(JSON.parse(raw));
  } catch {
    return getDefaultReportNumberingConfig();
  }
}

export function saveReportNumberingConfig(
  scopeUid: string | null | undefined,
  config: ReportNumberingConfig
): ReportNumberingConfig {
  const clean = sanitizeReportNumberingConfig(config);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(getStorageKey(scopeUid), JSON.stringify(clean));
    } catch {
      // Ignore storage errors gracefully
    }
  }
  return clean;
}

export function formatReportRefNumber(
  config: ReportNumberingConfig,
  seqNumber?: number,
  yearOverride?: number
): string {
  const num = Math.max(1, Math.floor(seqNumber ?? config.nextNumber));
  const pad = Math.max(1, Math.min(6, Math.floor(config.padLength || 3)));
  const padded = String(num).padStart(pad, '0');
  const fullYear = yearOverride ?? new Date().getFullYear();
  const shortYear = String(fullYear).slice(-2);

  const core = config.includeYear ? `${padded}/${shortYear}` : padded;
  const formattedCore = config.useKhmerDigits ? toKhmerDigits(core) : core;
  return `${config.prefix}${formattedCore}${config.suffix}`.trim();
}

export function hasConcreteReportReference(refText?: string | null): boolean {
  const trimmed = (refText || '').trim();
  if (!trimmed) return false;
  // Ignore blank official dotted placeholder strings like "លិខិតឧទ្ទេសនាមលេខ ..........។"
  const stripped = trimmed.replace(/[.\u2026_\s។]/g, '');
  if (!stripped) return false;
  if (/^(លិខិតឧទ្ទេសនាមលេខ|ReferenceLetterNo)$/i.test(stripped)) return false;
  return true;
}

export function issueNextReportNumber(
  scopeUid: string | null | undefined,
  configOverride?: ReportNumberingConfig,
  yearOverride?: number
): { referenceText: string; nextConfig: ReportNumberingConfig } {
  const current = configOverride
    ? sanitizeReportNumberingConfig(configOverride)
    : loadReportNumberingConfig(scopeUid);
  const referenceText = formatReportRefNumber(current, current.nextNumber, yearOverride);
  const nextConfig = saveReportNumberingConfig(scopeUid, {
    ...current,
    nextNumber: current.nextNumber + 1,
  });
  return { referenceText, nextConfig };
}
