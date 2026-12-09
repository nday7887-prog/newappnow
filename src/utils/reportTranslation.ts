import type { AttendanceEntry, SessionMeta } from '../types/attendance';
import { BLUEPRINT_LIMITS } from './attendanceLogic';

export interface ReportEnglishData {
  title?: string;
  reportTitle?: string;
  date?: string;
  institutionHeader?: string;
  reportLocation?: string;
  reportReference?: string;
  reportIntro?: string;
  meetingReport?: string;
  reportObjectives?: string;
  reportProcess?: string;
  reportStrengths?: string;
  reportImprovements?: string;
  reportChallenges?: string;
  reportSolutions?: string;
  reportSuggestions?: string;
  reportNextSteps?: string;
  reportConclusion?: string;
  reportLunarDate?: string;
  reportSolarDate?: string;
  reportApprovalTitle?: string;
  reportApprovalName?: string;
  reportReporterLabel?: string;
  organizerName?: string;
  organizerRole?: string;
  roles?: Record<string, string>;
}

const TRANSLATABLE_STRING_KEYS: ReadonlyArray<keyof Omit<ReportEnglishData, 'roles'>> = [
  'title',
  'reportTitle',
  'date',
  'institutionHeader',
  'reportLocation',
  'reportReference',
  'reportIntro',
  'meetingReport',
  'reportObjectives',
  'reportProcess',
  'reportStrengths',
  'reportImprovements',
  'reportChallenges',
  'reportSolutions',
  'reportSuggestions',
  'reportNextSteps',
  'reportConclusion',
  'reportLunarDate',
  'reportSolarDate',
  'reportApprovalTitle',
  'reportApprovalName',
  'reportReporterLabel',
  'organizerName',
  'organizerRole',
];

const FIELD_LIMITS: Record<keyof Omit<ReportEnglishData, 'roles'>, number> = {
  title: BLUEPRINT_LIMITS.TITLE_MAX,
  reportTitle: BLUEPRINT_LIMITS.TITLE_MAX,
  date: BLUEPRINT_LIMITS.DATE_MAX,
  institutionHeader: BLUEPRINT_LIMITS.INSTITUTION_MAX,
  reportLocation: BLUEPRINT_LIMITS.LOCATION_MAX,
  reportReference: BLUEPRINT_LIMITS.REFERENCE_MAX,
  reportIntro: BLUEPRINT_LIMITS.SECTION_MAX,
  meetingReport: BLUEPRINT_LIMITS.REPORT_MAX,
  reportObjectives: BLUEPRINT_LIMITS.SECTION_MAX,
  reportProcess: BLUEPRINT_LIMITS.PROCESS_MAX,
  reportStrengths: BLUEPRINT_LIMITS.SECTION_MAX,
  reportImprovements: BLUEPRINT_LIMITS.SECTION_MAX,
  reportChallenges: BLUEPRINT_LIMITS.SECTION_MAX,
  reportSolutions: BLUEPRINT_LIMITS.SECTION_MAX,
  reportSuggestions: BLUEPRINT_LIMITS.SECTION_MAX,
  reportNextSteps: BLUEPRINT_LIMITS.SECTION_MAX,
  reportConclusion: BLUEPRINT_LIMITS.SECTION_MAX,
  reportLunarDate: BLUEPRINT_LIMITS.SHORT_LABEL_MAX,
  reportSolarDate: BLUEPRINT_LIMITS.SHORT_LABEL_MAX,
  reportApprovalTitle: BLUEPRINT_LIMITS.SHORT_LABEL_MAX,
  reportApprovalName: BLUEPRINT_LIMITS.NAME_MAX,
  reportReporterLabel: BLUEPRINT_LIMITS.SHORT_LABEL_MAX,
  organizerName: BLUEPRINT_LIMITS.NAME_MAX,
  organizerRole: BLUEPRINT_LIMITS.ROLE_MAX,
};

const PROMPT_STORAGE_KEY = 'attendance_report_prompt_template_v1';

export const DEFAULT_REPORT_TRANSLATION_PROMPT = `You are an expert bilingual translator specializing in official Cambodian Ministry, NGO, and educational reports (Khmer -> Formal English).

Task:
Translate every Khmer value inside the JSON object below into natural, formal, official English suitable for an institutional meeting/workshop report.

Strict Rules:
1. Return ONLY a single valid JSON object inside a \`\`\`json code block with the EXACT same keys.
2. Preserve multi-line structure, bullet prefixes ("-", "❖"), and numbered lists (e.g. "1.", "2.") inside string values.
3. For the "roles" object, translate each Khmer job title key into a concise English job title while keeping the exact Khmer key unchanged.
4. Transliterate Cambodian proper names cleanly into standard Romanized Khmer (e.g., "សុខ សំណាង" -> "Sok Samnang") where appropriate.
5. Do NOT omit, rename, or add extra keys.`;

export function getStoredPromptTemplate(): string {
  if (typeof window === 'undefined') return DEFAULT_REPORT_TRANSLATION_PROMPT;
  try {
    const val = window.localStorage.getItem(PROMPT_STORAGE_KEY);
    return val && val.trim() ? val : DEFAULT_REPORT_TRANSLATION_PROMPT;
  } catch {
    return DEFAULT_REPORT_TRANSLATION_PROMPT;
  }
}

export function saveStoredPromptTemplate(template: string): void {
  if (typeof window === 'undefined') return;
  try {
    const trimmed = template.trim();
    if (!trimmed || trimmed === DEFAULT_REPORT_TRANSLATION_PROMPT) {
      window.localStorage.removeItem(PROMPT_STORAGE_KEY);
    } else {
      window.localStorage.setItem(PROMPT_STORAGE_KEY, template.slice(0, 6000));
    }
  } catch {
    // Ignore storage errors
  }
}

export function buildReportTranslationPayload(
  meta: SessionMeta,
  entries: readonly AttendanceEntry[] = []
): ReportEnglishData {
  const payload: ReportEnglishData = {};
  for (const key of TRANSLATABLE_STRING_KEYS) {
    const val = (meta[key] || '').trim();
    if (val) {
      payload[key] = val;
    }
  }

  const uniqueRoles = new Set<string>();
  for (const entry of entries) {
    const cleanRole = entry.role.trim();
    if (cleanRole) uniqueRoles.add(cleanRole);
  }
  if (meta.organizerRole.trim()) {
    uniqueRoles.add(meta.organizerRole.trim());
  }
  if (uniqueRoles.size > 0) {
    const rolesMap: Record<string, string> = {};
    for (const r of uniqueRoles) {
      rolesMap[r] = r;
    }
    payload.roles = rolesMap;
  }
  return payload;
}

export function buildCombinedTranslationPrompt(
  instructionTemplate: string,
  meta: SessionMeta,
  entries: readonly AttendanceEntry[] = []
): string {
  const cleanInstruction = (instructionTemplate || DEFAULT_REPORT_TRANSLATION_PROMPT).trim();
  const payload = buildReportTranslationPayload(meta, entries);
  return `${cleanInstruction}\n\nJSON Data to Translate:\n\`\`\`json\n${JSON.stringify(payload, null, 2)}\n\`\`\``;
}

function extractJsonCandidate(rawInput: string): string | null {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) return null;

  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fencedMatch && fencedMatch[1]) {
    return fencedMatch[1].trim();
  }

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

export function parseImportedEnglishTranslation(rawInput: string):
  | { ok: true; data: ReportEnglishData; fieldCount: number; serialized: string }
  | { ok: false } {
  const candidate = extractJsonCandidate(rawInput);
  if (!candidate) return { ok: false };

  let parsed: unknown;
  try {
    parsed = JSON.parse(candidate);
  } catch {
    return { ok: false };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false };
  }

  const obj = parsed as Record<string, unknown>;
  const cleaned: ReportEnglishData = {};
  let fieldCount = 0;

  for (const key of TRANSLATABLE_STRING_KEYS) {
    const val = obj[key];
    if (typeof val === 'string') {
      const normalized = val.trim().slice(0, FIELD_LIMITS[key]);
      if (normalized) {
        cleaned[key] = normalized;
        fieldCount += 1;
      }
    }
  }

  if (obj.roles && typeof obj.roles === 'object' && !Array.isArray(obj.roles)) {
    const rolesMap: Record<string, string> = {};
    let roleCount = 0;
    for (const [k, v] of Object.entries(obj.roles as Record<string, unknown>)) {
      if (roleCount >= 60) break;
      if (typeof v === 'string') {
        const cleanKey = k.trim().slice(0, BLUEPRINT_LIMITS.ROLE_MAX);
        const cleanVal = v.trim().slice(0, BLUEPRINT_LIMITS.ROLE_MAX);
        if (cleanKey && cleanVal) {
          rolesMap[cleanKey] = cleanVal;
          rolesMap[cleanKey.toLowerCase()] = cleanVal;
          roleCount += 1;
        }
      }
    }
    if (Object.keys(rolesMap).length > 0) {
      cleaned.roles = rolesMap;
      fieldCount += roleCount;
    }
  }

  if (fieldCount === 0) {
    return { ok: false };
  }

  let serialized = JSON.stringify(cleaned);
  if (serialized.length > BLUEPRINT_LIMITS.ENGLISH_JSON_MAX) {
    // Trim longest narrative fields safely if combined JSON nears 25KB cap
    const compact: ReportEnglishData = { ...cleaned };
    for (const key of TRANSLATABLE_STRING_KEYS) {
      if (typeof compact[key] === 'string' && JSON.stringify(compact).length > BLUEPRINT_LIMITS.ENGLISH_JSON_MAX) {
        compact[key] = compact[key]!.slice(0, 1200);
      }
    }
    serialized = JSON.stringify(compact).slice(0, BLUEPRINT_LIMITS.ENGLISH_JSON_MAX);
  }

  return { ok: true, data: cleaned, fieldCount, serialized };
}

export function parseStoredReportEnglishJson(raw?: string): ReportEnglishData {
  if (!raw || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as ReportEnglishData;
  } catch {
    return {};
  }
}

export function countTranslatedFields(raw?: string): number {
  const data = parseStoredReportEnglishJson(raw);
  let count = 0;
  for (const key of TRANSLATABLE_STRING_KEYS) {
    if (typeof data[key] === 'string' && data[key]!.trim()) {
      count += 1;
    }
  }
  if (data.roles && Object.keys(data.roles).length > 0) {
    count += 1;
  }
  return count;
}
