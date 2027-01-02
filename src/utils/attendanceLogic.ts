import type {
  AppLanguage,
  AppendixPhoto,
  AttendanceEntry,
  AttendanceStats,
  ExportScope,
  Gender,
  GenderFilter,
  RoleSortConfig,
  RoleSummary,
  SessionListItem,
  SessionMeta,
} from '../types/attendance';
import { getGenderDisplayLabel, getLocalizedRoleLabel } from './i18n';

// Synchronized verbatim with firebase-blueprint.json
export const BLUEPRINT_LIMITS = {
  ID_MAX: 128,
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  TITLE_MIN: 1,
  TITLE_MAX: 200,
  DATE_MAX: 120,
  NAME_MIN: 1,
  NAME_MAX: 120,
  ROLE_MIN: 1,
  ROLE_MAX: 120,
  PHONE_MIN: 1,
  PHONE_MAX: 30,
  SIGNATURE_MAX: 150000,
  REPORT_MAX: 5000,
  INSTITUTION_MAX: 500,
  LOCATION_MAX: 300,
  REFERENCE_MAX: 300,
  SECTION_MAX: 2000,
  PROCESS_MAX: 4000,
  SHORT_LABEL_MAX: 200,
  ENGLISH_JSON_MAX: 25000,
  PHOTO_DATA_MAX: 450000,
  CAPTION_MAX: 200,
} as const;

export const KHMER_MONTHS = [
  'មករា',
  'កុម្ភៈ',
  'មីនា',
  'មេសា',
  'ឧសភា',
  'មិថុនា',
  'កក្កដា',
  'សីហា',
  'កញ្ញា',
  'តុលា',
  'វិច្ឆិកា',
  'ធ្នូ',
] as const;

const KHMER_DIGITS = ['០', '១', '២', '៣', '៤', '៥', '៦', '៧', '៨', '៩'] as const;

export function toKhmerDigits(value: number | string): string {
  return String(value).replace(/\d/g, (d) => KHMER_DIGITS[Number(d)] ?? d);
}

const ROMAN_NUMERALS: readonly string[] = [
  'I',
  'II',
  'III',
  'IV',
  'V',
  'VI',
  'VII',
  'VIII',
  'IX',
  'X',
  'XI',
  'XII',
];

export function toRomanNumeral(num: number): string {
  if (num >= 1 && num <= ROMAN_NUMERALS.length) {
    return ROMAN_NUMERALS[num - 1];
  }
  return String(num);
}

export interface ReportSectionNumbers {
  objectives: string | null;
  composition: string;
  process: string | null;
  achievements: string | null;
  strengthsSub: string | null;
  improvementsSub: string | null;
  challenges: string | null;
  solutions: string | null;
  suggestions: string | null;
  nextSteps: string | null;
  conclusion: string | null;
}

export function computeReportSectionNumbers(
  content: Pick<
    ResolvedReportContent,
    | 'reportObjectives'
    | 'reportProcess'
    | 'reportStrengths'
    | 'reportImprovements'
    | 'reportChallenges'
    | 'reportSolutions'
    | 'reportSuggestions'
    | 'reportNextSteps'
    | 'reportConclusion'
  >,
  language: AppLanguage = 'km'
): ReportSectionNumbers {
  let cursor = 0;
  const nextRoman = () => {
    cursor += 1;
    return toRomanNumeral(cursor);
  };
  const fmtSub = (n: number) => (language === 'en' ? String(n) : toKhmerDigits(n));

  const objectives = content.reportObjectives.trim() ? nextRoman() : null;
  const composition = nextRoman();
  const process = content.reportProcess.trim() ? nextRoman() : null;
  const hasStrengths = Boolean(content.reportStrengths.trim());
  const hasImprovements = Boolean(content.reportImprovements.trim());
  const achievements = hasStrengths || hasImprovements ? nextRoman() : null;

  let subCursor = 0;
  const strengthsSub = hasStrengths ? fmtSub(++subCursor) : null;
  const improvementsSub = hasImprovements ? fmtSub(++subCursor) : null;

  const challenges = content.reportChallenges.trim() ? nextRoman() : null;
  const solutions = content.reportSolutions.trim() ? nextRoman() : null;
  const suggestions = content.reportSuggestions.trim() ? nextRoman() : null;
  const nextSteps = content.reportNextSteps.trim() ? nextRoman() : null;
  const conclusion = content.reportConclusion.trim() ? nextRoman() : null;

  return {
    objectives,
    composition,
    process,
    achievements,
    strengthsSub,
    improvementsSub,
    challenges,
    solutions,
    suggestions,
    nextSteps,
    conclusion,
  };
}

export const ENGLISH_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export function getDefaultKhmerDate(date: Date = new Date()): string {
  return `ថ្ងៃទី${date.getDate()} ខែ${KHMER_MONTHS[date.getMonth()]} ឆ្នាំ${date.getFullYear()}`;
}

export function getDefaultEnglishDate(date: Date = new Date()): string {
  return `${ENGLISH_MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
}

const KHMER_DATE_PATTERN = /^ថ្ងៃទី\s*([0-9០-៩]+)\s+ខែ([^\s]+)\s+ឆ្នាំ\s*([0-9០-៩]+)$/;
const ENGLISH_DATE_PATTERN = /^([A-Za-z]+)\s+([0-9]{1,2}),\s*([0-9]{4})$/;

function toAsciiDigits(value: string): string {
  return value.replace(/[០-៩]/g, (ch) => {
    const idx = KHMER_DIGITS.indexOf(ch as (typeof KHMER_DIGITS)[number]);
    return idx >= 0 ? String(idx) : ch;
  });
}

export function formatReportDateForLanguage(dateStr: string, language: AppLanguage): string {
  const trimmed = dateStr.trim();
  if (!trimmed) {
    return language === 'en' ? getDefaultEnglishDate() : getDefaultKhmerDate();
  }
  if (language === 'en') {
    const kmMatch = trimmed.match(KHMER_DATE_PATTERN);
    if (kmMatch) {
      const day = Number(toAsciiDigits(kmMatch[1]));
      const monthIdx = KHMER_MONTHS.indexOf(kmMatch[2] as (typeof KHMER_MONTHS)[number]);
      const year = toAsciiDigits(kmMatch[3]);
      if (monthIdx >= 0 && !Number.isNaN(day) && year) {
        return `${ENGLISH_MONTHS[monthIdx]} ${day}, ${year}`;
      }
    }
    return trimmed;
  }
  const enMatch = trimmed.match(ENGLISH_DATE_PATTERN);
  if (enMatch) {
    const monthIdx = ENGLISH_MONTHS.findIndex(
      (m) => m.toLowerCase() === enMatch[1].toLowerCase()
    );
    const day = Number(enMatch[2]);
    const year = enMatch[3];
    if (monthIdx >= 0 && !Number.isNaN(day) && year) {
      return `ថ្ងៃទី${day} ខែ${KHMER_MONTHS[monthIdx]} ឆ្នាំ${year}`;
    }
  }
  return trimmed;
}

export function isValidBlueprintId(id: string): boolean {
  return (
    typeof id === 'string' &&
    id.length >= 1 &&
    id.length <= BLUEPRINT_LIMITS.ID_MAX &&
    BLUEPRINT_LIMITS.ID_PATTERN.test(id)
  );
}

export function generateSessionId(): string {
  const rand = Math.random().toString(36).substring(2, 7);
  return `room_${Date.now().toString(36)}_${rand}`;
}

export function generateRecordId(prefix = 'rec'): string {
  const rand = Math.random().toString(36).substring(2, 7);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export interface ValidationResult {
  valid: boolean;
  error?: string;
}

export function validateAttendanceInput(
  input: {
    fullName: string;
    gender: Gender;
    role: string;
    phone: string;
    signature: string;
  },
  language: AppLanguage = 'km'
): ValidationResult {
  const isEn = language === 'en';
  const fullName = input.fullName.trim();
  const role = input.role.trim();
  const phone = input.phone.trim();

  if (!fullName) {
    return { valid: false, error: isEn ? 'Please enter full name!' : 'សូមបញ្ចូលឈ្មោះពេញ!' };
  }
  if (fullName.length > BLUEPRINT_LIMITS.NAME_MAX) {
    return {
      valid: false,
      error: isEn
        ? `Full name cannot exceed ${BLUEPRINT_LIMITS.NAME_MAX} characters!`
        : `ឈ្មោះពេញមិនត្រូវលើស ${BLUEPRINT_LIMITS.NAME_MAX} តួអក្សរទេ!`,
    };
  }
  if (input.gender !== 'ប្រុស' && input.gender !== 'ស្រី') {
    return {
      valid: false,
      error: isEn ? 'Please select a valid gender!' : 'សូមជ្រើសរើសភេទឱ្យបានត្រឹមត្រូវ!',
    };
  }
  if (!role) {
    return {
      valid: false,
      error: isEn ? 'Please enter role or occupation!' : 'សូមបញ្ចូលតួនាទី ឬមុខរបរ!',
    };
  }
  if (role.length > BLUEPRINT_LIMITS.ROLE_MAX) {
    return {
      valid: false,
      error: isEn
        ? `Role cannot exceed ${BLUEPRINT_LIMITS.ROLE_MAX} characters!`
        : `តួនាទីមិនត្រូវលើស ${BLUEPRINT_LIMITS.ROLE_MAX} តួអក្សរទេ!`,
    };
  }
  if (!phone) {
    return {
      valid: false,
      error: isEn ? 'Please enter phone number!' : 'សូមបញ្ចូលលេខទូរស័ព្ទ!',
    };
  }
  if (phone.length > BLUEPRINT_LIMITS.PHONE_MAX) {
    return {
      valid: false,
      error: isEn
        ? `Phone number cannot exceed ${BLUEPRINT_LIMITS.PHONE_MAX} characters!`
        : `លេខទូរស័ព្ទមិនត្រូវលើស ${BLUEPRINT_LIMITS.PHONE_MAX} តួអក្សរទេ!`,
    };
  }
  if (!input.signature || input.signature.trim().length === 0) {
    return {
      valid: false,
      error: isEn
        ? 'Please draw your digital signature first!'
        : 'សូមគូសហត្ថលេខាឌីជីថលជាមុនសិន!',
    };
  }
  if (input.signature.length > BLUEPRINT_LIMITS.SIGNATURE_MAX) {
    return {
      valid: false,
      error: isEn
        ? 'Signature image is too large, please sign again!'
        : 'ទំហំហត្ថលេខាធំពេក សូមគូសម្តងទៀត!',
    };
  }
  return { valid: true };
}

export type AttendanceFieldKey = 'fullName' | 'gender' | 'role' | 'phone' | 'signature';

export interface AttendanceFieldErrorsResult {
  valid: boolean;
  firstErrorKey?: AttendanceFieldKey;
  fieldErrors: Partial<Record<AttendanceFieldKey, string>>;
  missingLabels: string[];
  summaryError?: string;
}

export function getAttendanceFieldErrors(
  input: {
    fullName: string;
    gender: Gender;
    role: string;
    phone: string;
    signature: string;
  },
  language: AppLanguage = 'km'
): AttendanceFieldErrorsResult {
  const isEn = language === 'en';
  const fieldErrors: Partial<Record<AttendanceFieldKey, string>> = {};
  const missingLabels: string[] = [];
  let firstErrorKey: AttendanceFieldKey | undefined;

  const recordError = (key: AttendanceFieldKey, label: string, msg: string) => {
    if (!firstErrorKey) firstErrorKey = key;
    fieldErrors[key] = msg;
    missingLabels.push(label);
  };

  const fullName = input.fullName.trim();
  const role = input.role.trim();
  const phone = input.phone.trim();

  if (!fullName) {
    recordError(
      'fullName',
      isEn ? 'Full Name' : 'ឈ្មោះពេញ',
      isEn ? 'Please enter full name!' : 'សូមបញ្ចូលឈ្មោះពេញ!'
    );
  } else if (fullName.length > BLUEPRINT_LIMITS.NAME_MAX) {
    recordError(
      'fullName',
      isEn ? 'Full Name' : 'ឈ្មោះពេញ',
      isEn
        ? `Full name cannot exceed ${BLUEPRINT_LIMITS.NAME_MAX} characters!`
        : `ឈ្មោះពេញមិនត្រូវលើស ${BLUEPRINT_LIMITS.NAME_MAX} តួអក្សរទេ!`
    );
  }

  if (input.gender !== 'ប្រុស' && input.gender !== 'ស្រី') {
    recordError(
      'gender',
      isEn ? 'Gender' : 'ភេទ',
      isEn ? 'Please select a valid gender!' : 'សូមជ្រើសរើសភេទឱ្យបានត្រឹមត្រូវ!'
    );
  }

  if (!role) {
    recordError(
      'role',
      isEn ? 'Role / Occupation' : 'តួនាទី ឬមុខរបរ',
      isEn ? 'Please enter role or occupation!' : 'សូមបញ្ចូលតួនាទី ឬមុខរបរ!'
    );
  } else if (role.length > BLUEPRINT_LIMITS.ROLE_MAX) {
    recordError(
      'role',
      isEn ? 'Role / Occupation' : 'តួនាទី ឬមុខរបរ',
      isEn
        ? `Role cannot exceed ${BLUEPRINT_LIMITS.ROLE_MAX} characters!`
        : `តួនាទីមិនត្រូវលើស ${BLUEPRINT_LIMITS.ROLE_MAX} តួអក្សរទេ!`
    );
  }

  if (!phone) {
    recordError(
      'phone',
      isEn ? 'Phone Number' : 'លេខទូរស័ព្ទ',
      isEn ? 'Please enter phone number!' : 'សូមបញ្ចូលលេខទូរស័ព្ទ!'
    );
  } else if (phone.length > BLUEPRINT_LIMITS.PHONE_MAX) {
    recordError(
      'phone',
      isEn ? 'Phone Number' : 'លេខទូរស័ព្ទ',
      isEn
        ? `Phone number cannot exceed ${BLUEPRINT_LIMITS.PHONE_MAX} characters!`
        : `លេខទូរស័ព្ទមិនត្រូវលើស ${BLUEPRINT_LIMITS.PHONE_MAX} តួអក្សរទេ!`
    );
  }

  if (!input.signature || input.signature.trim().length === 0) {
    recordError(
      'signature',
      isEn ? 'Digital Signature' : 'ហត្ថលេខាឌីជីថល',
      isEn
        ? 'Please draw your digital signature first!'
        : 'សូមគូសហត្ថលេខាឌីជីថលជាមុនសិន!'
    );
  } else if (input.signature.length > BLUEPRINT_LIMITS.SIGNATURE_MAX) {
    recordError(
      'signature',
      isEn ? 'Digital Signature' : 'ហត្ថលេខាឌីជីថល',
      isEn
        ? 'Signature image is too large, please sign again!'
        : 'ទំហំហត្ថលេខាធំពេក សូមគូសម្តងទៀត!'
    );
  }

  if (!firstErrorKey) {
    return { valid: true, fieldErrors: {}, missingLabels: [] };
  }

  const summaryError = isEn
    ? `Please complete: ${missingLabels.join(', ')}`
    : `សូមបំពេញព័ត៌មាន៖ ${missingLabels.join(', ')}`;

  return {
    valid: false,
    firstErrorKey,
    fieldErrors,
    missingLabels,
    summaryError,
  };
}

export function dedupeEntriesById(entries: readonly AttendanceEntry[]): AttendanceEntry[] {
  const indexById = new Map<string, number>();
  const result: AttendanceEntry[] = [];
  for (const entry of entries) {
    if (!entry || !entry.id) continue;
    const existingIdx = indexById.get(entry.id);
    if (existingIdx === undefined) {
      indexById.set(entry.id, result.length);
      result.push(entry);
    } else if (entry.updatedAtMs >= result[existingIdx].updatedAtMs) {
      result[existingIdx] = entry;
    }
  }
  return result;
}

export const ADMIN_EMAIL = 'nday7887@gmail.com';

export function canViewFullOrganizerWorkspace(params: {
  isSignedInVerified: boolean;
  userUid?: string | null;
  userEmail?: string | null;
  isAdminUser?: boolean;
  sessionOwnerId: string;
  enteredViaParticipantLink: boolean;
}): boolean {
  if (!params.isSignedInVerified || !params.userUid) {
    return false;
  }
  const isApproved =
    params.isAdminUser === true ||
    (typeof params.userEmail === 'string' &&
      params.userEmail.toLowerCase() === ADMIN_EMAIL.toLowerCase());
  if (!isApproved) {
    return false;
  }
  return params.sessionOwnerId === params.userUid;
}

export function sanitizeSessionMetaForSave(meta: SessionMeta): SessionMeta {
  const safeTitle =
    (meta.title || '').trim().slice(0, BLUEPRINT_LIMITS.TITLE_MAX) ||
    'បញ្ជីវត្តមានអ្នកចូលរួមកិច្ចប្រជុំ';
  return {
    ...meta,
    title: safeTitle,
    reportTitle: (meta.reportTitle || '').trim().slice(0, BLUEPRINT_LIMITS.TITLE_MAX),
    reportEnglishJson: (meta.reportEnglishJson || '').slice(0, BLUEPRINT_LIMITS.ENGLISH_JSON_MAX),
    date: (meta.date || '').slice(0, BLUEPRINT_LIMITS.DATE_MAX),
    organizerName: (meta.organizerName || '').slice(0, BLUEPRINT_LIMITS.NAME_MAX),
    organizerRole: (meta.organizerRole || '').slice(0, BLUEPRINT_LIMITS.ROLE_MAX),
    organizerSignature: (meta.organizerSignature || '').slice(0, BLUEPRINT_LIMITS.SIGNATURE_MAX),
    meetingReport: (meta.meetingReport || '').slice(0, BLUEPRINT_LIMITS.REPORT_MAX),
    institutionHeader: (meta.institutionHeader || '').slice(0, BLUEPRINT_LIMITS.INSTITUTION_MAX),
    reportLocation: (meta.reportLocation || '').slice(0, BLUEPRINT_LIMITS.LOCATION_MAX),
    reportReference: (meta.reportReference || '').slice(0, BLUEPRINT_LIMITS.REFERENCE_MAX),
    reportIntro: (meta.reportIntro || '').slice(0, BLUEPRINT_LIMITS.SECTION_MAX),
    reportObjectives: (meta.reportObjectives || '').slice(0, BLUEPRINT_LIMITS.SECTION_MAX),
    reportProcess: (meta.reportProcess || '').slice(0, BLUEPRINT_LIMITS.PROCESS_MAX),
    reportStrengths: (meta.reportStrengths || '').slice(0, BLUEPRINT_LIMITS.SECTION_MAX),
    reportImprovements: (meta.reportImprovements || '').slice(0, BLUEPRINT_LIMITS.SECTION_MAX),
    reportChallenges: (meta.reportChallenges || '').slice(0, BLUEPRINT_LIMITS.SECTION_MAX),
    reportSolutions: (meta.reportSolutions || '').slice(0, BLUEPRINT_LIMITS.SECTION_MAX),
    reportSuggestions: (meta.reportSuggestions || '').slice(0, BLUEPRINT_LIMITS.SECTION_MAX),
    reportNextSteps: (meta.reportNextSteps || '').slice(0, BLUEPRINT_LIMITS.SECTION_MAX),
    reportConclusion: (meta.reportConclusion || '').slice(0, BLUEPRINT_LIMITS.SECTION_MAX),
    reportLunarDate: (meta.reportLunarDate || '').slice(0, BLUEPRINT_LIMITS.SHORT_LABEL_MAX),
    reportSolarDate: (meta.reportSolarDate || '').slice(0, BLUEPRINT_LIMITS.SHORT_LABEL_MAX),
    reportApprovalTitle: (meta.reportApprovalTitle || '').slice(0, BLUEPRINT_LIMITS.SHORT_LABEL_MAX),
    reportApprovalName: (meta.reportApprovalName || '').slice(0, BLUEPRINT_LIMITS.NAME_MAX),
    reportApprovalSignature: (meta.reportApprovalSignature || '').slice(
      0,
      BLUEPRINT_LIMITS.SIGNATURE_MAX
    ),
    reportReporterLabel: (meta.reportReporterLabel || '').slice(0, BLUEPRINT_LIMITS.SHORT_LABEL_MAX),
    isPublicCheckIn: meta.isPublicCheckIn ?? true,
    allowParticipantViewList: meta.allowParticipantViewList ?? true,
    checkInOpenAtMs: normalizeEpochMs(meta.checkInOpenAtMs),
    checkInCloseAtMs: normalizeEpochMs(meta.checkInCloseAtMs),
    viewListOpenAtMs: normalizeEpochMs(meta.viewListOpenAtMs),
    viewListCloseAtMs: normalizeEpochMs(meta.viewListCloseAtMs),
    isDeleted: Boolean(meta.isDeleted),
  };
}

function normalizeEpochMs(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 0;
  return Math.min(Math.floor(value), 4102444800000);
}

const DEFAULT_SESSION_TITLE_KM = 'បញ្ជីវត្តមានអ្នកចូលរួមកិច្ចប្រជុំ';
const DEFAULT_SESSION_TITLE_EN = 'Meeting Attendance List';

function buildStaticOfficialTemplate(
  language: AppLanguage,
  titleText: string,
  dateText: string,
  locationOverride?: string
): {
  institutionHeader: string;
  reportLocation: string;
  reportReference: string;
  reportIntro: string;
  reportObjectives: string;
  reportProcess: string;
  reportStrengths: string;
  reportImprovements: string;
  reportChallenges: string;
  reportSolutions: string;
  reportSuggestions: string;
  reportNextSteps: string;
  reportConclusion: string;
  reportLunarDate: string;
  reportSolarDate: string;
  reportApprovalTitle: string;
  reportReporterLabel: string;
} {
  if (language === 'en') {
    const loc = locationOverride?.trim() || 'At Target School Cluster Assembly Center';
    return {
      institutionHeader:
        'Ministry of Education, Youth and Sport\nGeneral Department of Education\nPrimary Education Department',
      reportLocation: loc,
      reportReference: 'Reference Letter No. ....................................',
      reportIntro: `${titleText} was held on ${dateText} ${loc} with the coordination and active participation of school management, facilitators, and relevant participants.`,
      reportObjectives:
        'Participants will gain practical skills to support priority tasks at target schools:\n- Understand clearly the operational guidelines and practical implementation steps for school management, teachers, and stakeholders\n- Identify key expected outputs for coaching and monitoring priority tasks in line with quality standards.',
      reportProcess:
        '❖ Day 1:\n1. Opening Ceremony of the Workshop / Meeting\n2. Welcome remarks, introductions, expectations, schedule, and ground rules\n3. Workshop objectives and core thematic presentations\n4. Day 1 wrap-up and reflection\n❖ Day 2:\n1. Review of Day 1 content and hands-on practice\n2. Data utilization and annual operational planning\n3. Summary remarks and closing ceremony.',
      reportStrengths:
        '- Participants attended actively, stayed engaged throughout, and respected the scheduled timetable.\n- Participants gained clear knowledge and practical skills for implementing their tasks.\n- Productive experience sharing and lively group discussions took place.',
      reportImprovements:
        '- Hands-on practice with digital tools was slightly slow for some participants, requiring additional guidance.\n- Time allocated for data entry practice was limited relative to the volume of content.',
      reportChallenges:
        '- Internet connectivity at some cluster venues was unstable, causing occasional difficulty accessing online tools.',
      reportSolutions:
        '- Technical staff and facilitators assisted participants directly with system usage and shared mobile hotspots during practical exercises.',
      reportSuggestions:
        '- Request leadership and technical units to continue regular mentoring visits and technical advisory support for target schools.',
      reportNextSteps:
        '- School management should organize cascade training (internal workshops) for teachers at their respective schools.\n- Finalize annual operational plans and performance agreements according to the schedule.',
      reportConclusion:
        'Overall, the workshop/meeting proceeded smoothly and achieved commendable outcomes. Through this capacity-building session, participants acquired clear knowledge, practical skills, and technical tools aimed at improving work quality.',
      reportLunarDate: '',
      reportSolarDate: `Date: ${dateText}`,
      reportApprovalTitle: 'Management Committee',
      reportReporterLabel: 'Prepared by',
    };
  }

  const loc = locationOverride?.trim() || 'នៅទីតាំងប្រមូលផ្តុំនៃកម្រងសាលារៀនគោលដៅ';
  return {
    institutionHeader: 'ក្រសួងអប់រំ យុវជន និងកីឡា\nអគ្គនាយកដ្ឋានអប់រំ\nនាយកដ្ឋានបឋមសិក្សា',
    reportLocation: loc,
    reportReference: 'លិខិតឧទ្ទេសនាមលេខ ....................................។',
    reportIntro: `${titleText} បានប្រព្រឹត្តទៅ${dateText} ${loc} ក្រោមការសម្របសម្រួល និងចូលរួមពីសំណាក់គណៈគ្រប់គ្រង អ្នកសម្របសម្រួល និងសិក្ខាកាមពាក់ព័ន្ធ។`,
    reportObjectives:
      'សិក្ខាកាមនឹងទទួលបានបំណិនល្អក្នុងការជួយធ្វើកិច្ចការអាទិភាព នៅតាមសាលារៀនគោលដៅ ៖\n- មានសមត្ថភាពយល់ដឹងច្បាស់អំពីខ្លឹមសារនៃសៀវភៅណែនាំប្រតិបត្តិ និងបំណិនក្នុងការអនុវត្តកិច្ចការអាទិភាពរបស់គណៈគ្រប់គ្រងសាលា គ្រូបង្រៀន និងអ្នកពាក់ព័ន្ធ\n- កំណត់បានអំពីលទ្ធផលរំពឹងទុកជាគន្លឹះៗ សម្រាប់ការបង្វឹកកិច្ចការអាទិភាព ដើម្បីឆ្លើយតបតាមស្តង់ដា។',
    reportProcess:
      '❖ នៅថ្ងៃទី១ ៖\n1. ពិធីបើកវគ្គសិក្ខាសាលា / កិច្ចប្រជុំ\n2. មតិស្វាគមន៍ និងការណែនាំខ្លួន ការរំពឹងទុក ពេលវេលា និងគោលការណ៍វគ្គ\n3. គោលបំណងនៃវគ្គសិក្ខាសាលា និងបទបង្ហាញខ្លឹមសារគោល\n4. បូកសរុប និងឆ្លុះបញ្ចាំងថ្ងៃទី១\n❖ នៅថ្ងៃទី២ ៖\n1. រំឭកខ្លឹមសារថ្ងៃទី១ និងអនុវត្តជាក់ស្តែង\n2. ការប្រើប្រាស់ទិន្នន័យ និងផែនការប្រតិបត្តិប្រចាំឆ្នាំ\n3. មតិបូកសរុប និងបិទកម្មវិធី។',
    reportStrengths:
      '- សិក្ខាកាមបានចូលរួមយ៉ាងសកម្ម ពេញលេញ និងគោរពពេលវេលាបានល្អតាមកម្មវិធីដែលបានគ្រោងទុក។\n- សិក្ខាកាមទទួលបានចំណេះដឹង និងបំណិនច្បាស់លាស់ក្នុងការអនុវត្តការងារ។\n- មានការផ្លាស់ប្តូរបទពិសោធន៍ និងពិភាក្សាក្រុមយ៉ាងផុលផុស។',
    reportImprovements:
      '- ការអនុវត្តជាក់ស្តែងលើប្រព័ន្ធឌីជីថលសម្រាប់សិក្ខាកាមមួយចំនួននៅមានភាពយឺតយ៉ាវបន្តិច ទាមទារការជួយជ្រោមជ្រែងបន្ថែម។\n- ពេលវេលាសម្រាប់ការហ្វឹកហាត់បញ្ចូលទិន្នន័យនៅមានកម្រិត បើធៀបនឹងបរិមាណខ្លឹមសារ។',
    reportChallenges:
      '- សេវាអ៊ីនធឺណិតនៅតាមទីតាំងប្រមូលផ្តុំមួយចំនួនមានភាពរអាក់រអួល ដែលធ្វើឱ្យការចូលប្រើប្រាស់ប្រព័ន្ធជួបការលំបាក។',
    reportSolutions:
      '- ក្រុមការងារបច្ចេកទេស និងគ្រូឧទ្ទេសបានជួយសម្របសម្រួលបង្ហាញពីរបៀបប្រើប្រាស់ប្រព័ន្ធ និងចែករំលែកបណ្តាញអ៊ីនធឺណិតបន្ថែមក្នុងពេលហ្វឹកហាត់។',
    reportSuggestions:
      '- ស្នើសុំឱ្យថ្នាក់ដឹកនាំ និងអង្គភាពជំនាញបន្តចុះគាំទ្រ និងផ្តល់ប្រឹក្សាបច្ចេកទេសដល់សាលារៀនជាប្រចាំ។',
    reportNextSteps:
      '- គណៈគ្រប់គ្រងត្រូវរៀបចំការបណ្តុះបណ្តាលបន្ត (សិក្ខាសាលាផ្ទៃក្នុង) ជូនដល់លោកគ្រូ អ្នកគ្រូនៅតាមអង្គភាពរបស់ខ្លួន។\n- រៀបចំផែនការប្រតិបត្តិប្រចាំឆ្នាំ និងកិច្ចព្រមព្រៀងលទ្ធផលការងារឱ្យបានរួចរាល់តាមកាលកំណត់។',
    reportConclusion:
      'ជារួម វគ្គសិក្ខាសាលាបានប្រព្រឹត្តទៅដោយរលូន និងទទួលបានលទ្ធផលគួរជាទីមោទនៈ។ តាមរយៈវគ្គបណ្តុះបណ្តាលនេះ អ្នកចូលរួមទទួលបាននូវចំណេះដឹង ជំនាញ និងឧបករណ៍បច្ចេកទេសច្បាស់លាស់ សំដៅលើកកម្ពស់គុណភាពការងារឱ្យកាន់តែប្រសើរឡើង។',
    reportLunarDate: 'ថ្ងៃ............... ខែ......... ឆ្នាំមមី អដ្ឋស័ក ព.ស.២៥៧០',
    reportSolarDate: `..............., ត្រូវនឹង${toKhmerDigits(dateText)}`,
    reportApprovalTitle: 'គណៈគ្រប់គ្រងវគ្គ',
    reportReporterLabel: 'អ្នកធ្វើរបាយការណ៍',
  };
}

export function createOfficialReportTemplateDefaults(
  meta: SessionMeta,
  language: AppLanguage = 'km'
): Partial<SessionMeta> {
  const isEn = language === 'en';
  const rawTitle = (meta.reportTitle || meta.title || '').trim();
  const titleText =
    isEn && (!rawTitle || rawTitle === DEFAULT_SESSION_TITLE_KM)
      ? DEFAULT_SESSION_TITLE_EN
      : !isEn && (!rawTitle || rawTitle === DEFAULT_SESSION_TITLE_EN)
        ? DEFAULT_SESSION_TITLE_KM
        : rawTitle || (isEn ? 'Capacity Building Workshop...' : 'សិក្ខាសាលាអភិវឌ្ឍសមត្ថភាព...');
  const rawDate = meta.date?.trim() || '';
  const dateText = rawDate
    ? formatReportDateForLanguage(rawDate, language)
    : isEn
      ? getDefaultEnglishDate()
      : getDefaultKhmerDate();
  const defaults = buildStaticOfficialTemplate(language, titleText, dateText);

  const kmDateText = rawDate
    ? formatReportDateForLanguage(rawDate, 'km')
    : getDefaultKhmerDate();
  const enDateText = rawDate
    ? formatReportDateForLanguage(rawDate, 'en')
    : getDefaultEnglishDate();
  const kmSample = buildStaticOfficialTemplate('km', titleText, kmDateText);
  const enSample = buildStaticOfficialTemplate('en', titleText, enDateText);

  const pickOrReplaceDefault = (
    current: string,
    targetVal: string,
    otherDefault: string
  ): string => {
    const trimmed = current.trim();
    if (!trimmed || trimmed === otherDefault.trim()) {
      return targetVal;
    }
    return trimmed;
  };

  const otherSample = isEn ? kmSample : enSample;

  return {
    institutionHeader: pickOrReplaceDefault(
      meta.institutionHeader,
      defaults.institutionHeader,
      otherSample.institutionHeader
    ),
    reportLocation: pickOrReplaceDefault(
      meta.reportLocation,
      defaults.reportLocation,
      otherSample.reportLocation
    ),
    reportReference: pickOrReplaceDefault(
      meta.reportReference,
      defaults.reportReference,
      otherSample.reportReference
    ),
    reportIntro: pickOrReplaceDefault(meta.reportIntro, defaults.reportIntro, otherSample.reportIntro),
    reportObjectives: pickOrReplaceDefault(
      meta.reportObjectives,
      defaults.reportObjectives,
      otherSample.reportObjectives
    ),
    reportProcess: pickOrReplaceDefault(
      meta.reportProcess,
      defaults.reportProcess,
      otherSample.reportProcess
    ),
    reportStrengths: pickOrReplaceDefault(
      meta.reportStrengths,
      defaults.reportStrengths,
      otherSample.reportStrengths
    ),
    reportImprovements: pickOrReplaceDefault(
      meta.reportImprovements,
      defaults.reportImprovements,
      otherSample.reportImprovements
    ),
    reportChallenges: pickOrReplaceDefault(
      meta.reportChallenges,
      defaults.reportChallenges,
      otherSample.reportChallenges
    ),
    reportSolutions: pickOrReplaceDefault(
      meta.reportSolutions,
      defaults.reportSolutions,
      otherSample.reportSolutions
    ),
    reportSuggestions: pickOrReplaceDefault(
      meta.reportSuggestions,
      defaults.reportSuggestions,
      otherSample.reportSuggestions
    ),
    reportNextSteps: pickOrReplaceDefault(
      meta.reportNextSteps,
      defaults.reportNextSteps,
      otherSample.reportNextSteps
    ),
    reportConclusion: pickOrReplaceDefault(
      meta.reportConclusion,
      defaults.reportConclusion,
      otherSample.reportConclusion
    ),
    reportLunarDate:
      isEn && meta.reportLunarDate.trim() === kmSample.reportLunarDate.trim()
        ? ''
        : pickOrReplaceDefault(
            meta.reportLunarDate,
            defaults.reportLunarDate,
            otherSample.reportLunarDate
          ),
    reportSolarDate: pickOrReplaceDefault(
      meta.reportSolarDate,
      defaults.reportSolarDate,
      otherSample.reportSolarDate
    ),
    reportApprovalTitle: pickOrReplaceDefault(
      meta.reportApprovalTitle,
      defaults.reportApprovalTitle,
      otherSample.reportApprovalTitle
    ),
    reportReporterLabel: pickOrReplaceDefault(
      meta.reportReporterLabel,
      defaults.reportReporterLabel,
      otherSample.reportReporterLabel
    ),
  };
}

export function hasStructuredReportContent(meta: SessionMeta): boolean {
  return Boolean(
    meta.meetingReport.trim() ||
      meta.reportIntro.trim() ||
      meta.reportObjectives.trim() ||
      meta.reportProcess.trim() ||
      meta.reportStrengths.trim() ||
      meta.reportImprovements.trim() ||
      meta.reportChallenges.trim() ||
      meta.reportSolutions.trim() ||
      meta.reportSuggestions.trim() ||
      meta.reportNextSteps.trim() ||
      meta.reportConclusion.trim()
  );
}

export function calculateAttendanceStats(entries: readonly AttendanceEntry[]): AttendanceStats {
  let male = 0;
  let female = 0;
  for (const entry of entries) {
    if (entry.gender === 'ប្រុស') male += 1;
    else if (entry.gender === 'ស្រី') female += 1;
  }
  return {
    total: entries.length,
    male,
    female,
  };
}

export const DEFAULT_ROLE_SORT_CONFIG: RoleSortConfig = {
  mode: 'count_desc',
  customOrder: [],
};

export function getRoleHierarchyRank(roleName: string): number {
  const raw = roleName.trim().toLowerCase();
  if (!raw || raw === 'មិនបានបញ្ជាក់' || raw === 'unspecified' || raw.includes('ផ្សេង') || raw === 'other') {
    return 120;
  }
  // Normalize Khmer dotted abbreviations (e.g., គ.គ.ស.)
  const compact = raw.replace(/[\s.,៖]/g, '');

  // Check deputy / vice variants BEFORE senior variants to prevent substring collisions
  if (raw.includes('នាយករង') || raw.includes('deputy director') || raw.includes('vice principal')) {
    return 20;
  }
  if (raw.includes('នាយក') || raw.includes('director') || raw.includes('principal')) {
    return 10;
  }
  if (raw.includes('អនុប្រធាន') || raw.includes('vice chair') || raw.includes('deputy head') || raw.includes('vice president')) {
    return 40;
  }
  if (raw.includes('ប្រធាន') || raw.includes('chair') || raw.includes('president') || raw.includes('head')) {
    return 30;
  }
  if (raw.includes('លេខា') || raw.includes('secretary')) {
    return 50;
  }
  if (
    raw.includes('គណនេយ្យ') ||
    raw.includes('បេឡា') ||
    raw.includes('ហិរញ្ញ') ||
    raw.includes('accountant') ||
    raw.includes('treasurer') ||
    raw.includes('finance')
  ) {
    return 60;
  }
  if (
    raw.includes('គ្រូ') ||
    raw.includes('សាស្ត្រាចារ្យ') ||
    raw.includes('teacher') ||
    raw.includes('instructor') ||
    raw.includes('lecturer')
  ) {
    return 70;
  }
  if (raw.includes('បណ្ណារក្ស') || raw.includes('librarian')) {
    return 80;
  }
  if (
    compact.includes('គគស') ||
    raw.includes('គណៈកម្មការ') ||
    raw.includes('committee') ||
    raw.includes('board')
  ) {
    return 90;
  }
  if (
    raw.includes('សមាជិក') ||
    raw.includes('បុគ្គលិក') ||
    raw.includes('មន្ត្រី') ||
    raw.includes('អ្នកសម្របសម្រួល') ||
    raw.includes('member') ||
    raw.includes('staff') ||
    raw.includes('officer') ||
    raw.includes('coordinator')
  ) {
    return 100;
  }
  if (
    raw.includes('មាតាបិតា') ||
    raw.includes('អាណាព្យាបាល') ||
    raw.includes('សិស្ស') ||
    raw.includes('parent') ||
    raw.includes('guardian') ||
    raw.includes('student')
  ) {
    return 110;
  }
  return 105;
}

export function sortRoleSummaries(
  summaries: readonly RoleSummary[],
  sortConfig?: RoleSortConfig
): RoleSummary[] {
  const mode = sortConfig?.mode || 'count_desc';
  const orderIndexMap = new Map<string, number>();
  if (mode === 'custom' && Array.isArray(sortConfig?.customOrder)) {
    sortConfig.customOrder.forEach((role, idx) => {
      const key = role.trim().toLowerCase();
      if (key && !orderIndexMap.has(key)) {
        orderIndexMap.set(key, idx);
      }
    });
  }

  return [...summaries].sort((a, b) => {
    if (mode === 'custom') {
      const aIdx = orderIndexMap.get(a.role.trim().toLowerCase());
      const bIdx = orderIndexMap.get(b.role.trim().toLowerCase());
      if (aIdx !== undefined && bIdx !== undefined) return aIdx - bIdx;
      if (aIdx !== undefined) return -1;
      if (bIdx !== undefined) return 1;
    } else if (mode === 'alpha_asc') {
      const cmp = a.role.localeCompare(b.role, 'km');
      if (cmp !== 0) return cmp;
    } else if (mode === 'hierarchy') {
      const rankDiff = getRoleHierarchyRank(a.role) - getRoleHierarchyRank(b.role);
      if (rankDiff !== 0) return rankDiff;
    }

    // Default / deterministic tie-breaker: total desc -> female desc -> alphabetical
    if (b.total !== a.total) return b.total - a.total;
    if (b.female !== a.female) return b.female - a.female;
    return a.role.localeCompare(b.role, 'km');
  });
}

export function calculateRoleSummaries(
  entries: readonly AttendanceEntry[],
  sortConfig?: RoleSortConfig
): RoleSummary[] {
  const map = new Map<string, RoleSummary>();
  for (const entry of entries) {
    const cleanRole = entry.role.trim() || 'មិនបានបញ្ជាក់';
    const key = cleanRole.toLowerCase();
    let bucket = map.get(key);
    if (!bucket) {
      bucket = {
        role: cleanRole,
        total: 0,
        male: 0,
        female: 0,
      };
      map.set(key, bucket);
    }
    bucket.total += 1;
    if (entry.gender === 'ស្រី') {
      bucket.female += 1;
    } else {
      bucket.male += 1;
    }
  }
  return sortRoleSummaries(Array.from(map.values()), sortConfig);
}

export function filterAttendanceEntries(
  entries: readonly AttendanceEntry[],
  searchQuery: string,
  genderFilter: GenderFilter = 'ALL',
  roleFilter = ''
): AttendanceEntry[] {
  const q = searchQuery.trim().toLowerCase();
  const normalizedRoleFilter = roleFilter.trim().toLowerCase();
  return entries.filter((item) => {
    if (genderFilter !== 'ALL' && item.gender !== genderFilter) {
      return false;
    }
    if (
      normalizedRoleFilter &&
      (item.role.trim() || 'មិនបានបញ្ជាក់').toLowerCase() !== normalizedRoleFilter
    ) {
      return false;
    }
    if (!q) return true;
    return (
      item.fullName.toLowerCase().includes(q) ||
      item.role.toLowerCase().includes(q) ||
      item.phone.toLowerCase().includes(q)
    );
  });
}

export function buildAvailableRolesList(
  entries: readonly AttendanceEntry[],
  customRoles: readonly string[] = [],
  sortConfig?: RoleSortConfig
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  const addRole = (raw: string) => {
    const clean = raw.trim().slice(0, BLUEPRINT_LIMITS.ROLE_MAX);
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    result.push(clean);
  };

  const summaries = calculateRoleSummaries(entries, sortConfig);
  for (const s of summaries) {
    addRole(s.role);
  }
  for (const custom of customRoles) {
    addRole(custom);
  }

  if (sortConfig && sortConfig.mode !== 'count_desc') {
    const summaryCountMap = new Map(summaries.map((s) => [s.role.trim().toLowerCase(), s.total]));
    const summaryFemaleMap = new Map(summaries.map((s) => [s.role.trim().toLowerCase(), s.female]));
    const pseudoSummaries: RoleSummary[] = result.map((role) => {
      const k = role.trim().toLowerCase();
      return {
        role,
        total: summaryCountMap.get(k) || 0,
        male: (summaryCountMap.get(k) || 0) - (summaryFemaleMap.get(k) || 0),
        female: summaryFemaleMap.get(k) || 0,
      };
    });
    return sortRoleSummaries(pseudoSummaries, sortConfig).map((r) => r.role);
  }

  return result;
}

export function mergeRolesInEntries(
  entries: readonly AttendanceEntry[],
  sourceRoles: readonly string[],
  targetRole: string,
  now: number = Date.now()
): { nextEntries: AttendanceEntry[]; updatedEntries: AttendanceEntry[] } {
  const cleanTarget = targetRole.trim().slice(0, BLUEPRINT_LIMITS.ROLE_MAX);
  if (!cleanTarget || sourceRoles.length === 0) {
    return { nextEntries: [...entries], updatedEntries: [] };
  }
  const sourceSet = new Set(
    sourceRoles
      .map((r) => (r.trim() || 'មិនបានបញ្ជាក់').toLowerCase())
      .filter(Boolean)
  );
  const updatedEntries: AttendanceEntry[] = [];
  const nextEntries = entries.map((entry) => {
    const currentNorm = (entry.role.trim() || 'មិនបានបញ្ជាក់').toLowerCase();
    if (!sourceSet.has(currentNorm) || entry.role.trim() === cleanTarget) {
      return entry;
    }
    const updated: AttendanceEntry = {
      ...entry,
      role: cleanTarget,
      updatedAtMs: now,
    };
    updatedEntries.push(updated);
    return updated;
  });
  return { nextEntries, updatedEntries };
}

export function reassignEntriesRole(
  entries: readonly AttendanceEntry[],
  entryIds: readonly string[],
  targetRole: string,
  now: number = Date.now()
): { nextEntries: AttendanceEntry[]; updatedEntries: AttendanceEntry[] } {
  const cleanTarget = targetRole.trim().slice(0, BLUEPRINT_LIMITS.ROLE_MAX);
  if (!cleanTarget || entryIds.length === 0) {
    return { nextEntries: [...entries], updatedEntries: [] };
  }
  const idSet = new Set(entryIds);
  const updatedEntries: AttendanceEntry[] = [];
  const nextEntries = entries.map((entry) => {
    if (!idSet.has(entry.id) || entry.role.trim() === cleanTarget) {
      return entry;
    }
    const updated: AttendanceEntry = {
      ...entry,
      role: cleanTarget,
      updatedAtMs: now,
    };
    updatedEntries.push(updated);
    return updated;
  });
  return { nextEntries, updatedEntries };
}

export function filterSavedSessions(
  sessions: readonly SessionListItem[],
  searchQuery: string,
  showTrash: boolean
): SessionListItem[] {
  const q = searchQuery.trim().toLowerCase();
  return sessions.filter((item) => {
    const itemDeleted = Boolean(item.isDeleted);
    if (itemDeleted !== showTrash) return false;
    if (!q) return true;
    return (
      (item.title || '').toLowerCase().includes(q) ||
      (item.date || '').toLowerCase().includes(q) ||
      item.id.toLowerCase().includes(q)
    );
  });
}

export function buildParticipantShareUrl(
  baseHref: string,
  params: {
    sessionId: string;
    title?: string;
    location?: string;
    date?: string;
  }
): string {
  const url = new URL(baseHref);
  // Keep only origin + pathname and ultra-short parameters so social links stay compact and clean
  url.search = '';
  url.hash = '';
  url.searchParams.set('s', params.sessionId);
  url.searchParams.set('p', '1');
  return url.toString();
}

export function buildSocialShareMessage(params: {
  title?: string;
  location?: string;
  date?: string;
  shareUrl: string;
  language?: AppLanguage;
}): string {
  const lang = params.language === 'en' ? 'en' : 'km';
  const appHeading =
    lang === 'en' ? 'Digital Attendance System' : 'ប្រព័ន្ធចុះវត្តមានឌីជីថល';
  const titleLabel = lang === 'en' ? 'Meeting' : 'កិច្ចប្រជុំ';
  const locationLabel = lang === 'en' ? 'Location' : 'ទីតាំង';
  const dateLabel = lang === 'en' ? 'Date' : 'កាលបរិច្ឆេទ';

  const lines: string[] = [`📋 ${appHeading}`];
  const cleanTitle = (params.title || '').trim();
  const cleanLocation = (params.location || '').trim();
  const cleanDate = (params.date || '').trim();
  if (cleanTitle) lines.push(`• ${titleLabel}: ${cleanTitle}`);
  if (cleanLocation) lines.push(`• ${locationLabel}: ${cleanLocation}`);
  if (cleanDate) lines.push(`• ${dateLabel}: ${cleanDate}`);
  lines.push(params.shareUrl);
  return lines.join('\n');
}

export function escapeHtmlText(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function getFileDateSuffix(date: Date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function sanitizeExportFileName(rawName: string, fallback = 'បញ្ជីវត្តមាន'): string {
  const withoutExt = String(rawName || '')
    .trim()
    .replace(/\.(docx?|xlsx?|pdf)$/i, '');
  const cleaned = withoutExt
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, 120)
    .trim();
  return cleaned || fallback;
}

export function buildDefaultExportFileName(
  meta: SessionMeta,
  language: AppLanguage = 'km',
  scope: ExportScope = 'both'
): string {
  const fallback =
    language === 'en' ? 'Meeting Attendance List' : 'បញ្ជីវត្តមានអ្នកចូលរួមកិច្ចប្រជុំ';
  const rawReportTitle = (meta.reportTitle || meta.title || '').trim();
  const baseTitle = rawReportTitle
    ? sanitizeExportFileName(resolveReportViewData(meta, language).title, fallback)
    : fallback;
  if (scope === 'attendance') {
    return sanitizeExportFileName(
      `${baseTitle} - ${language === 'en' ? 'Attendance List' : 'បញ្ជីវត្តមាន'}`,
      fallback
    );
  }
  if (scope === 'report') {
    return sanitizeExportFileName(
      `${baseTitle} - ${language === 'en' ? 'Report' : 'របាយការណ៍'}`,
      fallback
    );
  }
  return baseTitle;
}

function formatLinesAsHtmlParagraphs(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return '';
  return trimmed
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line) => line.length > 0)
    .map((line) => {
      const escaped = escapeHtmlText(line);
      if (line.startsWith('❖')) {
        return `<p style="margin: 6px 0 3px 16px; font-weight: bold;">${escaped}</p>`;
      }
      if (line.startsWith('-') || line.startsWith('−')) {
        return `<p style="margin: 2px 0 2px 24px;">${escaped}</p>`;
      }
      if (/^[0-9០-៩]+\./.test(line)) {
        return `<p style="margin: 2px 0 2px 32px;">${escaped}</p>`;
      }
      return `<p style="margin: 3px 0; text-indent: 24px;">${escaped}</p>`;
    })
    .join('');
}

export interface ResolvedReportContent {
  institutionLines: string[];
  title: string;
  attendanceTitle: string;
  linkedProgramTitle: string;
  date: string;
  reportLocation: string;
  reportReference: string;
  reportIntro: string;
  meetingReport: string;
  reportObjectives: string;
  reportProcess: string;
  reportStrengths: string;
  reportImprovements: string;
  reportChallenges: string;
  reportSolutions: string;
  reportSuggestions: string;
  reportNextSteps: string;
  reportConclusion: string;
  reportLunarDate: string;
  reportSolarDate: string;
  reportApprovalTitle: string;
  reportApprovalName: string;
  reportReporterLabel: string;
  organizerName: string;
  organizerRole: string;
}

function parseEnglishJsonSafe(raw?: string): Record<string, unknown> {
  if (!raw || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, unknown>;
  } catch {
    return {};
  }
}

export function getReportEnglishRolesMap(meta: SessionMeta): Record<string, string> | undefined {
  const parsed = parseEnglishJsonSafe(meta.reportEnglishJson);
  const rawRoles = parsed.roles;
  if (!rawRoles || typeof rawRoles !== 'object' || Array.isArray(rawRoles)) {
    return undefined;
  }
  const map: Record<string, string> = {};
  for (const [k, v] of Object.entries(rawRoles as Record<string, unknown>)) {
    if (typeof v === 'string' && v.trim()) {
      map[k.trim()] = v.trim();
      map[k.trim().toLowerCase()] = v.trim();
    }
  }
  return Object.keys(map).length > 0 ? map : undefined;
}

export function resolveReportViewData(
  meta: SessionMeta,
  language: AppLanguage = 'km'
): ResolvedReportContent {
  const isEn = language === 'en';
  const enObj = isEn ? parseEnglishJsonSafe(meta.reportEnglishJson) : {};
  const enStr = (key: string): string => {
    const val = enObj[key];
    return typeof val === 'string' ? val.trim() : '';
  };

  const rawAttendanceTitle = (meta.title || '').trim();
  const baseAttendanceTitle =
    isEn && (!rawAttendanceTitle || rawAttendanceTitle === DEFAULT_SESSION_TITLE_KM)
      ? DEFAULT_SESSION_TITLE_EN
      : !isEn && (!rawAttendanceTitle || rawAttendanceTitle === DEFAULT_SESSION_TITLE_EN)
        ? DEFAULT_SESSION_TITLE_KM
        : rawAttendanceTitle || (isEn ? DEFAULT_SESSION_TITLE_EN : DEFAULT_SESSION_TITLE_KM);
  const attendanceTitle = (isEn && enStr('title')) || baseAttendanceTitle;

  const rawReportTitle = (meta.reportTitle || '').trim();
  const rawTitle = rawReportTitle || rawAttendanceTitle;
  const baseTitle =
    isEn && (!rawTitle || rawTitle === DEFAULT_SESSION_TITLE_KM)
      ? DEFAULT_SESSION_TITLE_EN
      : !isEn && (!rawTitle || rawTitle === DEFAULT_SESSION_TITLE_EN)
        ? DEFAULT_SESSION_TITLE_KM
        : rawTitle || (isEn ? DEFAULT_SESSION_TITLE_EN : DEFAULT_SESSION_TITLE_KM);
  const title = (isEn && (enStr('reportTitle') || enStr('title'))) || baseTitle;

  const effectiveReportTitle = (isEn && enStr('reportTitle')) || rawReportTitle;
  const linkedProgramTitle =
    effectiveReportTitle &&
    effectiveReportTitle !== attendanceTitle &&
    !attendanceTitle.includes(effectiveReportTitle)
      ? effectiveReportTitle
      : '';

  const rawDate = meta.date.trim();
  const date =
    (isEn && enStr('date')) || (rawDate ? formatReportDateForLanguage(rawDate, language) : '');

  // Compare against static templates in the opposite language so standard template sections switch cleanly
  const kmTitleSample = rawTitle || DEFAULT_SESSION_TITLE_KM;
  const kmDateSample = rawDate ? formatReportDateForLanguage(rawDate, 'km') : getDefaultKhmerDate();
  const enTitleSample =
    !rawTitle || rawTitle === DEFAULT_SESSION_TITLE_KM ? DEFAULT_SESSION_TITLE_EN : rawTitle;
  const enDateSample = rawDate ? formatReportDateForLanguage(rawDate, 'en') : getDefaultEnglishDate();

  const kmTpl = buildStaticOfficialTemplate('km', kmTitleSample, kmDateSample, meta.reportLocation);
  const enTpl = buildStaticOfficialTemplate('en', enTitleSample, enDateSample, meta.reportLocation);
  const targetTpl = isEn ? enTpl : kmTpl;
  const sourceTpl = isEn ? kmTpl : enTpl;

  const mapIfDefault = (raw: string, targetDefault: string, sourceDefault: string): string => {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    if (trimmed === sourceDefault.trim()) return targetDefault;
    return trimmed;
  };

  const instOverride = isEn ? enStr('institutionHeader') : '';
  const instRaw = meta.institutionHeader.trim();
  const instSource =
    instOverride ||
    (!instRaw || instRaw === sourceTpl.institutionHeader.trim()
      ? targetTpl.institutionHeader
      : instRaw);
  const institutionLines = instSource
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const kmLocDefault = 'នៅទីតាំងប្រមូលផ្តុំនៃកម្រងសាលារៀនគោលដៅ';
  const enLocDefault = 'At Target School Cluster Assembly Center';
  const rawLoc = meta.reportLocation.trim();
  const reportLocation =
    (isEn && enStr('reportLocation')) ||
    (isEn && rawLoc === kmLocDefault
      ? enLocDefault
      : !isEn && rawLoc === enLocDefault
        ? kmLocDefault
        : rawLoc);

  const kmIntroExact = buildStaticOfficialTemplate('km', kmTitleSample, kmDateSample).reportIntro;
  const enIntroExact = buildStaticOfficialTemplate('en', enTitleSample, enDateSample).reportIntro;
  const rawIntro = meta.reportIntro.trim();
  const reportIntro =
    (isEn && enStr('reportIntro')) ||
    (isEn && rawIntro === kmIntroExact
      ? enIntroExact
      : !isEn && rawIntro === enIntroExact
        ? kmIntroExact
        : rawIntro);

  const enRolesMap = isEn ? getReportEnglishRolesMap(meta) : undefined;
  const orgName = (isEn && enStr('organizerName')) || meta.organizerName.trim();
  const orgRole =
    (isEn && enStr('organizerRole')) ||
    (meta.organizerRole.trim()
      ? getLocalizedRoleLabel(meta.organizerRole, language, enRolesMap)
      : '');

  const lunarRaw = meta.reportLunarDate.trim();
  const reportLunarDate = isEn
    ? enStr('reportLunarDate') || (lunarRaw === kmTpl.reportLunarDate.trim() ? '' : lunarRaw)
    : lunarRaw || 'ថ្ងៃ............... ខែ......... ឆ្នាំ...... ព.ស.២៥៧០';

  const solarRaw = meta.reportSolarDate.trim();
  const kmLegacySolarDefault = `..............., ត្រូវនឹង${rawDate ? formatReportDateForLanguage(rawDate, 'km') : getDefaultKhmerDate()}`;
  const rawResolvedSolarDate =
    (isEn && enStr('reportSolarDate')) ||
    (!solarRaw ||
    solarRaw === sourceTpl.reportSolarDate.trim() ||
    solarRaw === targetTpl.reportSolarDate.trim() ||
    (!isEn && solarRaw === kmLegacySolarDefault)
      ? isEn
        ? date || 'Date: ..........................'
        : `..............., ត្រូវនឹង${date ? toKhmerDigits(date) : 'ថ្ងៃទី...... ខែ...... ឆ្នាំ២០២៦'}`
      : solarRaw);
  const reportSolarDate = isEn ? rawResolvedSolarDate : toKhmerDigits(rawResolvedSolarDate);

  const reportApprovalTitle =
    (isEn && enStr('reportApprovalTitle')) ||
    mapIfDefault(
      meta.reportApprovalTitle,
      targetTpl.reportApprovalTitle,
      sourceTpl.reportApprovalTitle
    ) ||
    (isEn ? 'Management Committee' : 'គណៈគ្រប់គ្រងវគ្គ');

  const rawReporter = meta.reportReporterLabel.trim();
  const mappedReporter = mapIfDefault(
    rawReporter,
    targetTpl.reportReporterLabel,
    sourceTpl.reportReporterLabel
  );
  const reportReporterLabel =
    (isEn && enStr('reportReporterLabel')) ||
    mappedReporter ||
    (isEn
      ? orgRole
        ? `Prepared by (${orgRole})`
        : 'Prepared by'
      : orgRole
        ? `អ្នកធ្វើរបាយការណ៍ (${orgRole})`
        : 'អ្នកធ្វើរបាយការណ៍');

  return {
    institutionLines,
    title,
    attendanceTitle,
    linkedProgramTitle,
    date: isEn ? date : toKhmerDigits(date),
    reportLocation,
    reportReference:
      (isEn && enStr('reportReference')) ||
      mapIfDefault(meta.reportReference, targetTpl.reportReference, sourceTpl.reportReference),
    reportIntro,
    meetingReport: (isEn && enStr('meetingReport')) || meta.meetingReport.trim(),
    reportObjectives:
      (isEn && enStr('reportObjectives')) ||
      mapIfDefault(meta.reportObjectives, targetTpl.reportObjectives, sourceTpl.reportObjectives),
    reportProcess:
      (isEn && enStr('reportProcess')) ||
      mapIfDefault(meta.reportProcess, targetTpl.reportProcess, sourceTpl.reportProcess),
    reportStrengths:
      (isEn && enStr('reportStrengths')) ||
      mapIfDefault(meta.reportStrengths, targetTpl.reportStrengths, sourceTpl.reportStrengths),
    reportImprovements:
      (isEn && enStr('reportImprovements')) ||
      mapIfDefault(
        meta.reportImprovements,
        targetTpl.reportImprovements,
        sourceTpl.reportImprovements
      ),
    reportChallenges:
      (isEn && enStr('reportChallenges')) ||
      mapIfDefault(meta.reportChallenges, targetTpl.reportChallenges, sourceTpl.reportChallenges),
    reportSolutions:
      (isEn && enStr('reportSolutions')) ||
      mapIfDefault(meta.reportSolutions, targetTpl.reportSolutions, sourceTpl.reportSolutions),
    reportSuggestions:
      (isEn && enStr('reportSuggestions')) ||
      mapIfDefault(meta.reportSuggestions, targetTpl.reportSuggestions, sourceTpl.reportSuggestions),
    reportNextSteps:
      (isEn && enStr('reportNextSteps')) ||
      mapIfDefault(meta.reportNextSteps, targetTpl.reportNextSteps, sourceTpl.reportNextSteps),
    reportConclusion:
      (isEn && enStr('reportConclusion')) ||
      mapIfDefault(meta.reportConclusion, targetTpl.reportConclusion, sourceTpl.reportConclusion),
    reportLunarDate,
    reportSolarDate,
    reportApprovalTitle,
    reportApprovalName: (isEn && enStr('reportApprovalName')) || (meta.reportApprovalName || '').trim(),
    reportReporterLabel,
    organizerName: orgName,
    organizerRole: orgRole,
  };
}

export function buildWordExportHtml(params: {
  meta: SessionMeta;
  entries: readonly AttendanceEntry[];
  photos: readonly AppendixPhoto[];
  language?: AppLanguage;
  scope?: ExportScope;
  roleSortConfig?: RoleSortConfig;
}): string {
  const { meta, entries, photos, language = 'km', scope = 'both', roleSortConfig } = params;
  const isEnglish = language === 'en';
  const resolved = resolveReportViewData(meta, language);
  const enRolesMap = isEnglish ? getReportEnglishRolesMap(meta) : undefined;
  const includeReport = scope === 'report' || scope === 'both';
  const includeAttendance = scope === 'attendance' || scope === 'both';

  const stats = calculateAttendanceStats(entries);
  const roleSummaries = calculateRoleSummaries(entries, roleSortConfig);

  const orgSigHtml = meta.organizerSignature
    ? `<div style="height: 62px; margin: 4px 0 6px 0; text-align: center;"><img src="${meta.organizerSignature}" style="display: block; margin: 0 auto; max-height: 58px; max-width: 210px; width: auto;" /></div>`
    : `<div style="height: 62px; margin: 4px 0 6px 0;"></div>`;

  const approvalSigHtml = meta.reportApprovalSignature
    ? `<div style="height: 62px; margin: 4px 0 6px 0; text-align: center;"><img src="${meta.reportApprovalSignature}" style="display: block; margin: 0 auto; max-height: 58px; max-width: 210px; width: auto;" /></div>`
    : `<div style="height: 62px; margin: 4px 0 6px 0;"></div>`;

  const formatNum = (val: number) => (isEnglish ? String(val) : toKhmerDigits(val));

  const bodyFont = isEnglish
    ? "'Times New Roman', 'Battambang', Arial, sans-serif"
    : "'Khmer OS Battambang', 'Battambang', 'Kantumruy Pro', sans-serif";
  const headingFont = isEnglish
    ? "'Times New Roman', Georgia, serif"
    : "'Khmer OS Muol Light', 'Moul', serif";
  const buildWordSigNameBlock = (nameText: string, sigImgHtml: string) => `
    <table style="width: 180px; margin: 0 auto; border-collapse: collapse; border: none;">
      <tr>
        <td colspan="2" style="text-align: center; vertical-align: middle; border: none; padding: 0;">${sigImgHtml}</td>
      </tr>
      <tr>
        <td style="width: 66.667%; border: none; padding: 0;"></td>
        <td style="width: 33.333%; white-space: nowrap; text-align: left; vertical-align: top; border: none; padding: 0; font-family: ${headingFont}; font-size: 10pt; ${isEnglish ? 'font-weight: bold;' : 'font-weight: normal;'} line-height: 1.5;">${escapeHtmlText(nameText)}</td>
      </tr>
    </table>
  `;

  const compositionLinesHtml =
    roleSummaries.length > 0
      ? roleSummaries
          .map((r) => {
            const label = getLocalizedRoleLabel(r.role, language, enRolesMap);
            return `
          <tr>
            <td style="padding: 2px 8px 2px 24px;">− ${escapeHtmlText(label)}</td>
            <td style="padding: 2px 12px; width: 120px;">${isEnglish ? `Total ${formatNum(r.total)}` : `សរុប ${formatNum(r.total)}នាក់`}</td>
            <td style="padding: 2px 8px; width: 110px;">${isEnglish ? `Female ${formatNum(r.female)}` : `ស្រី ${formatNum(r.female)}នាក់`}</td>
          </tr>`;
          })
          .join('')
      : `<tr><td colspan="3" style="padding: 2px 24px; color: #64748b;">${
          isEnglish ? 'No participant composition data recorded yet' : 'មិនទាន់មានទិន្នន័យសមាសភាពចូលរួម'
        }</td></tr>`;

  const hasStructured = hasStructuredReportContent(meta);
  const shouldRenderReportSection =
    includeReport && (scope === 'report' || hasStructured);
  const shouldRenderPhotosSection = includeReport && photos.length > 0;

  let officialReportSectionHtml = '';
  if (shouldRenderReportSection) {
    const secNums = computeReportSectionNumbers(resolved, language);
    const sections: string[] = [];
    if (resolved.reportReference) {
      sections.push(
        `<p style="margin: 6px 0;"><strong>${isEnglish ? 'Reference:' : 'យោង៖'}</strong> ${escapeHtmlText(resolved.reportReference)}</p>`
      );
    }
    if (resolved.reportIntro) {
      sections.push(formatLinesAsHtmlParagraphs(resolved.reportIntro));
    } else if (resolved.meetingReport && !resolved.reportObjectives) {
      sections.push(formatLinesAsHtmlParagraphs(resolved.meetingReport));
    }

    if (resolved.reportObjectives && secNums.objectives) {
      sections.push(
        `<p style="margin: 10px 0 3px 0; font-weight: bold;">${secNums.objectives}. ${isEnglish ? 'Objectives:' : 'គោលបំណង៖'}</p>${formatLinesAsHtmlParagraphs(resolved.reportObjectives)}`
      );
    }

    sections.push(`
      <p style="margin: 10px 0 3px 0; font-weight: bold;">${secNums.composition}. ${isEnglish ? 'Participant Composition' : 'សមាសភាពចូលរួម'}</p>
      <table style="width: 100%; border-collapse: collapse; font-family: ${bodyFont}; font-size: 10pt;">
        <tbody>
          ${compositionLinesHtml}
          <tr>
            <td style="padding: 4px 12px 2px 0; text-align: right; font-weight: bold;">${isEnglish ? 'Grand Total' : 'សរុបរួម'}</td>
            <td style="padding: 4px 12px; font-weight: bold;">${isEnglish ? `${formatNum(stats.total)} participants` : `${formatNum(stats.total)}នាក់`}</td>
            <td style="padding: 4px 8px; font-weight: bold;">${isEnglish ? `Female ${formatNum(stats.female)}` : `ស្រី ${formatNum(stats.female)}នាក់`}</td>
          </tr>
        </tbody>
      </table>
    `);

    if (resolved.reportProcess && secNums.process) {
      sections.push(
        `<p style="margin: 10px 0 3px 0; font-weight: bold;">${secNums.process}. ${isEnglish ? 'Workshop / Meeting Process' : 'ដំណើរការនៃសិក្ខាសាលា / កិច្ចប្រជុំ'}</p>${formatLinesAsHtmlParagraphs(resolved.reportProcess)}`
      );
    }

    if (secNums.achievements) {
      sections.push(
        `<p style="margin: 10px 0 3px 0; font-weight: bold;">${secNums.achievements}. ${isEnglish ? 'Achievements' : 'លទ្ធផលសម្រេចបាន'}</p>`
      );
      if (resolved.reportStrengths && secNums.strengthsSub) {
        sections.push(
          `<p style="margin: 4px 0 2px 16px; font-weight: bold;">${secNums.strengthsSub}. ${isEnglish ? 'Strengths' : 'ចំណុចល្អ'}</p>${formatLinesAsHtmlParagraphs(resolved.reportStrengths)}`
        );
      }
      if (resolved.reportImprovements && secNums.improvementsSub) {
        sections.push(
          `<p style="margin: 4px 0 2px 16px; font-weight: bold;">${secNums.improvementsSub}. ${isEnglish ? 'Areas for Improvement' : 'ចំណុចកែលម្អ'}</p>${formatLinesAsHtmlParagraphs(resolved.reportImprovements)}`
        );
      }
    }

    if (resolved.reportChallenges && secNums.challenges) {
      sections.push(
        `<p style="margin: 10px 0 3px 0; font-weight: bold;">${secNums.challenges}. ${isEnglish ? 'Challenges / Remaining Issues' : 'បញ្ហាប្រឈម/ចំណុចសេសសល់'}</p>${formatLinesAsHtmlParagraphs(resolved.reportChallenges)}`
      );
    }
    if (resolved.reportSolutions && secNums.solutions) {
      sections.push(
        `<p style="margin: 10px 0 3px 0; font-weight: bold;">${secNums.solutions}. ${isEnglish ? 'Solutions' : 'ដំណោះស្រាយ'}</p>${formatLinesAsHtmlParagraphs(resolved.reportSolutions)}`
      );
    }
    if (resolved.reportSuggestions && secNums.suggestions) {
      sections.push(
        `<p style="margin: 10px 0 3px 0; font-weight: bold;">${secNums.suggestions}. ${isEnglish ? 'Suggestions' : 'សំណូមពរ'}</p>${formatLinesAsHtmlParagraphs(resolved.reportSuggestions)}`
      );
    }
    if (resolved.reportNextSteps && secNums.nextSteps) {
      sections.push(
        `<p style="margin: 10px 0 3px 0; font-weight: bold;">${secNums.nextSteps}. ${isEnglish ? 'Next Steps' : 'ជំហានបន្ទាប់'}</p>${formatLinesAsHtmlParagraphs(resolved.reportNextSteps)}`
      );
    }
    if (resolved.reportConclusion && secNums.conclusion) {
      sections.push(
        `<p style="margin: 10px 0 3px 0; font-weight: bold;">${secNums.conclusion}. ${isEnglish ? 'Conclusion' : 'សេចក្តីសន្និដ្ឋាន'}</p>${formatLinesAsHtmlParagraphs(resolved.reportConclusion)}`
      );
    }

    officialReportSectionHtml = `
      <div style="text-align: center; margin-bottom: 4px;">
        <p style="font-family: ${headingFont}; font-size: 12pt; ${isEnglish ? 'font-weight: bold;' : 'font-weight: normal;'} margin: 0;">${isEnglish ? 'KINGDOM OF CAMBODIA' : 'ព្រះរាជាណាចក្រកម្ពុជា'}</p>
        <p style="font-family: ${headingFont}; font-size: ${isEnglish ? '12pt' : '11pt'}; ${isEnglish ? 'font-weight: bold;' : 'font-weight: normal;'} margin: 2px 0 0 0;">${isEnglish ? 'NATION RELIGION KING' : 'ជាតិ សាសនា ព្រះមហាក្សត្រ'}</p>
      </div>
      <div style="text-align: left; margin-bottom: 10px; font-family: ${headingFont}; font-size: 11pt; ${isEnglish ? 'font-weight: bold;' : 'font-weight: normal;'} line-height: 1.55;">
        ${resolved.institutionLines.map((line) => `<p style="margin: 0;">${escapeHtmlText(line)}</p>`).join('')}
      </div>
      <div style="text-align: center; margin-bottom: 10px; font-family: ${headingFont}; font-size: 12pt; ${isEnglish ? 'font-weight: bold;' : 'font-weight: normal;'} line-height: 1.6;">
        <p style="margin: 0 0 4px 0;">${isEnglish ? 'REPORT' : 'របាយការណ៍'}</p>
        <p style="margin: 0 0 2px 0;">${escapeHtmlText(resolved.title)}</p>
        ${resolved.date ? `<p style="margin: 0;">${escapeHtmlText(resolved.date)}</p>` : ''}
        ${resolved.reportLocation ? `<p style="margin: 2px 0 0 0;">${escapeHtmlText(resolved.reportLocation)}</p>` : ''}
      </div>
      <div style="font-family: ${bodyFont}; font-size: 10pt; line-height: 1.65;">
        ${sections.join('')}
      </div>
      <table style="width: 100%; margin-top: 22px; border: none; font-family: ${bodyFont}; font-size: 10pt;">
        <tr>
          <td style="width: 45%; text-align: center; vertical-align: top; padding-top: 24px;">
            <p style="margin: 0; font-weight: bold;">${isEnglish ? 'Seen and Approved' : 'បានឃើញ និងឯកភាព'}</p>
            <p style="margin: 2px 0 0 0; font-weight: bold;">${escapeHtmlText(resolved.reportApprovalTitle)}</p>
            ${buildWordSigNameBlock(resolved.reportApprovalName || '....................', approvalSigHtml)}
          </td>
          <td style="width: 55%; text-align: center; vertical-align: top;">
            ${resolved.reportLunarDate ? `<p style="margin: 0;">${escapeHtmlText(resolved.reportLunarDate)}</p>` : ''}
            <p style="margin: 2px 0 4px 0;">${escapeHtmlText(resolved.reportSolarDate)}</p>
            <p style="margin: 0; font-weight: bold;">${escapeHtmlText(resolved.reportReporterLabel)}</p>
            ${buildWordSigNameBlock(resolved.organizerName || '....................', orgSigHtml)}
          </td>
        </tr>
      </table>
      ${shouldRenderPhotosSection || includeAttendance ? '<br clear="all" style="page-break-before: always;" />' : ''}
    `;
  }

  let photosAppendixHtml = '';
  if (shouldRenderPhotosSection) {
    let photoRows = '';
    for (let i = 0; i < photos.length; i += 2) {
      const p1 = photos[i];
      const p2 = photos[i + 1];
      const cap1 = p1.caption;
      const cap2 = p2 ? p2.caption : '';
      photoRows += `
        <tr>
          <td style="width: 50%; padding: 8px; text-align: center; vertical-align: top; border: 1px solid #334155;">
            <img src="${p1.dataUrl}" width="265" height="190" style="display: block; margin: 0 auto 4px auto;" />
            ${cap1 ? `<p style="margin: 0; font-family: ${bodyFont}; font-size: 10pt; color: #334155;">${escapeHtmlText(cap1)}</p>` : ''}
          </td>
          <td style="width: 50%; padding: 8px; text-align: center; vertical-align: top; border: 1px solid #334155;">
            ${
              p2
                ? `<img src="${p2.dataUrl}" width="265" height="190" style="display: block; margin: 0 auto 4px auto;" />
                   ${cap2 ? `<p style="margin: 0; font-family: ${bodyFont}; font-size: 10pt; color: #334155;">${escapeHtmlText(cap2)}</p>` : ''}`
                : ''
            }
          </td>
        </tr>
      `;
    }
    photosAppendixHtml = `
      <div style="text-align: center; margin-bottom: 10px;">
        <p style="font-family: ${headingFont}; font-size: 12pt; ${isEnglish ? 'font-weight: bold;' : 'font-weight: normal;'} margin: 0;">${isEnglish ? 'APPENDIX' : 'ឧបសម្ព័ន្ធ'}</p>
        <p style="font-family: ${headingFont}; font-size: 11pt; ${isEnglish ? 'font-weight: bold;' : 'font-weight: normal;'} margin: 3px 0 0 0;">${escapeHtmlText(resolved.title)}</p>
        <p style="font-family: ${bodyFont}; font-size: 10pt; font-weight: bold; margin: 3px 0 0 0;">${isEnglish ? 'Activity & Workshop Photographs' : 'រូបភាពដំណើរការ និងសកម្មភាព'}</p>
      </div>
      <table style="width: 100%; border-collapse: collapse;">
        <tbody>${photoRows}</tbody>
      </table>
      ${includeAttendance ? '<br clear="all" style="page-break-before: always;" />' : ''}
    `;
  }

  const rowsHtml = entries
    .map((item, idx) => {
      const genderLabel = getGenderDisplayLabel(item.gender, language);
      const roleLabel = getLocalizedRoleLabel(item.role, language, enRolesMap);
      return `
      <tr>
        <td style="border: 1px solid #334155; padding: 6px; text-align: center;">${formatNum(idx + 1)}</td>
        <td style="border: 1px solid #334155; padding: 6px; font-weight: bold;">${escapeHtmlText(item.fullName)}</td>
        <td style="border: 1px solid #334155; padding: 6px; text-align: center;">${escapeHtmlText(genderLabel)}</td>
        <td style="border: 1px solid #334155; padding: 6px;">${escapeHtmlText(roleLabel)}</td>
        <td style="border: 1px solid #334155; padding: 6px; text-align: center;">${escapeHtmlText(item.phone)}</td>
        <td style="border: 1px solid #334155; padding: 4px; text-align: center;">
          <img src="${item.signature}" style="display: block; margin: 0 auto; max-height: 54px; width: auto;" />
        </td>
      </tr>`;
    })
    .join('');

  const roleSummaryTableHtml =
    roleSummaries.length > 0
      ? `
      <div style="margin-top: 16px; font-family: ${bodyFont}; font-size: 10pt;">
        <h3 style="font-size: 10pt; margin: 0 0 6px 0;">${
          isEnglish
            ? 'Participant Composition Summary (By Role / Occupation)'
            : 'តារាងសមាសភាពចូលរួម (សរុបតាមតួនាទី និងមុខរបរ)'
        }</h3>
        <table style="width: 100%; border-collapse: collapse; font-family: ${bodyFont}; font-size: 10pt;">
          <thead>
            <tr style="background-color: #f1f5f9;">
              <th style="border: 1px solid #334155; padding: 6px; width: 45px;">${isEnglish ? 'No.' : 'ល.រ'}</th>
              <th style="border: 1px solid #334155; padding: 6px; text-align: left;">${isEnglish ? 'Role / Occupation' : 'តួនាទី ឬមុខរបរ'}</th>
              <th style="border: 1px solid #334155; padding: 6px; width: 85px;">${isEnglish ? 'Total' : 'សរុប'}</th>
              <th style="border: 1px solid #334155; padding: 6px; width: 75px;">${isEnglish ? 'Male' : 'ប្រុស'}</th>
              <th style="border: 1px solid #334155; padding: 6px; width: 75px;">${isEnglish ? 'Female' : 'ស្រី'}</th>
            </tr>
          </thead>
          <tbody>
            ${roleSummaries
              .map((r, idx) => {
                const roleLabel = getLocalizedRoleLabel(r.role, language, enRolesMap);
                return `
              <tr>
                <td style="border: 1px solid #334155; padding: 5px; text-align: center;">${formatNum(idx + 1)}</td>
                <td style="border: 1px solid #334155; padding: 5px;">${escapeHtmlText(roleLabel)}</td>
                <td style="border: 1px solid #334155; padding: 5px; text-align: center; font-weight: bold;">${isEnglish ? formatNum(r.total) : `${formatNum(r.total)} នាក់`}</td>
                <td style="border: 1px solid #334155; padding: 5px; text-align: center;">${isEnglish ? formatNum(r.male) : `${formatNum(r.male)} នាក់`}</td>
                <td style="border: 1px solid #334155; padding: 5px; text-align: center; font-weight: bold;">${isEnglish ? formatNum(r.female) : `${formatNum(r.female)} នាក់`}</td>
              </tr>`;
              })
              .join('')}
            <tr style="background-color: #f8fafc; font-weight: bold;">
              <td colspan="2" style="border: 1px solid #334155; padding: 5px; text-align: right;">${isEnglish ? 'Grand Total' : 'សរុបរួម'}</td>
              <td style="border: 1px solid #334155; padding: 5px; text-align: center;">${isEnglish ? formatNum(stats.total) : `${formatNum(stats.total)} នាក់`}</td>
              <td style="border: 1px solid #334155; padding: 5px; text-align: center;">${isEnglish ? formatNum(stats.male) : `${formatNum(stats.male)} នាក់`}</td>
              <td style="border: 1px solid #334155; padding: 5px; text-align: center;">${isEnglish ? formatNum(stats.female) : `${formatNum(stats.female)} នាក់`}</td>
            </tr>
          </tbody>
        </table>
      </div>
    `
      : '';

  const reportMatrixHtml =
    scope === 'report' && roleSummaryTableHtml
      ? `<br clear="all" style="page-break-before: always;" />${roleSummaryTableHtml}`
      : '';

  const attendanceListSectionHtml = includeAttendance
    ? `
      <div style="text-align: center; margin-bottom: 10px;">
        <p style="font-family: ${headingFont}; font-size: 12pt; ${isEnglish ? 'font-weight: bold;' : 'font-weight: normal;'} margin: 0;">${isEnglish ? 'KINGDOM OF CAMBODIA' : 'ព្រះរាជាណាចក្រកម្ពុជា'}</p>
        <p style="font-family: ${headingFont}; font-size: ${isEnglish ? '12pt' : '11pt'}; ${isEnglish ? 'font-weight: bold;' : 'font-weight: normal;'} margin: 2px 0 8px 0;">${isEnglish ? 'NATION RELIGION KING' : 'ជាតិ សាសនា ព្រះមហាក្សត្រ'}</p>
        <p style="font-family: ${headingFont}; font-size: 12pt; ${isEnglish ? 'font-weight: bold;' : 'font-weight: normal;'} margin: 0 0 4px 0;">${escapeHtmlText(resolved.attendanceTitle)}</p>
        ${resolved.linkedProgramTitle ? `<p style="font-family: ${headingFont}; font-size: 11pt; ${isEnglish ? 'font-weight: bold;' : 'font-weight: normal;'} margin: 0 0 4px 0;">${escapeHtmlText(resolved.linkedProgramTitle)}</p>` : ''}
        <p style="font-family: ${headingFont}; font-size: 12pt; ${isEnglish ? 'font-weight: bold;' : 'font-weight: normal;'} margin: 0;">${escapeHtmlText(resolved.date)}</p>
      </div>
      <table style="width: 100%; border-collapse: collapse; font-family: ${bodyFont}; font-size: 10pt;">
        <thead>
          <tr style="background-color: #e2e8f0;">
            <th style="border: 1px solid #334155; padding: 8px; width: 45px;">${isEnglish ? 'No.' : 'ល.រ'}</th>
            <th style="border: 1px solid #334155; padding: 8px;">${isEnglish ? 'Full Name' : 'ឈ្មោះ'}</th>
            <th style="border: 1px solid #334155; padding: 8px; width: 65px;">${isEnglish ? 'Gender' : 'ភេទ'}</th>
            <th style="border: 1px solid #334155; padding: 8px;">${isEnglish ? 'Role / Occupation' : 'តួនាទី ឬមុខរបរ'}</th>
            <th style="border: 1px solid #334155; padding: 8px; width: 115px;">${isEnglish ? 'Phone' : 'លេខទូរស័ព្ទ'}</th>
            <th style="border: 1px solid #334155; padding: 8px; width: 130px;">${isEnglish ? 'Signature' : 'ហត្ថលេខា'}</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>
      <p style="margin-top: 12px; font-family: ${bodyFont}; font-size: 10pt; font-weight: bold;">
        ${
          isEnglish
            ? `Total Participants: ${formatNum(stats.total)} (Male: ${formatNum(stats.male)}, Female: ${formatNum(stats.female)})`
            : `សរុបអ្នកចូលរួម៖ ${formatNum(stats.total)} នាក់ (ប្រុស៖ ${formatNum(stats.male)} នាក់, ស្រី៖ ${formatNum(stats.female)} នាក់)`
        }
      </p>
      ${roleSummaryTableHtml}
      <table style="width: 100%; margin-top: 24px; border: none; font-family: ${bodyFont}; font-size: 10pt;">
        <tr>
          <td style="width: 55%;"></td>
          <td style="width: 45%; text-align: center; vertical-align: top;">
            <p style="margin: 0; font-size: 10pt; font-weight: bold;">${
              isEnglish
                ? resolved.organizerRole
                  ? `Attendance Organizer (${escapeHtmlText(resolved.organizerRole)})`
                  : 'Attendance Organizer'
                : resolved.organizerRole
                  ? `អ្នករៀបចំបញ្ជីវត្តមាន (${escapeHtmlText(resolved.organizerRole)})`
                  : 'អ្នករៀបចំបញ្ជីវត្តមាន'
            }</p>
            ${buildWordSigNameBlock(
              resolved.organizerName ||
                (isEnglish ? 'Signature & Full Name' : 'ហត្ថលេខា និងឈ្មោះ'),
              orgSigHtml
            )}
          </td>
        </tr>
      </table>
    `
    : '';

  return `
    <html xmlns:o="urn:schemas-microsoft-com:office:office"
          xmlns:w="urn:schemas-microsoft-com:office:word"
          xmlns="http://www.w3.org/TR/REC-html40">
    <head>
      <meta charset="UTF-8">
      <title>${escapeHtmlText(resolved.title)}</title>
      <style>
        @page { size: A4 portrait; margin: 1.5cm; }
        body { font-family: ${bodyFont}; font-size: 10pt; color: #0f172a; }
      </style>
    </head>
    <body>
      ${officialReportSectionHtml}
      ${photosAppendixHtml}
      ${reportMatrixHtml}
      ${attendanceListSectionHtml}
    </body>
    </html>
  `;
}

export function createSeedDemoEntries(sessionId: string, ownerId = 'local_demo'): AttendanceEntry[] {
  const sampleSig =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAKAAAAAyCAYAAADbYdBlAAABOUlEQVR4nO3XQW7CMBAFUC7SK/X8vU27qoRQk3jGEyd03pNYQYzz58uBxwMAAAAAAAAAAIB38/H59f37unovNPNcPgVkudcCzpRQkQn5q3zZ8lQWmSaqCri1TqcSdr//sL3SRIPrWsCjDLvlMawyqNWhXz3UTOkU8sVWCNFgtgI9K+grBxoplELu2LvpSBhH4VWGe9Ugq77PKfkkUprIOmcVcHZ40e9dVYyWhRy5mZEbHQ1lJrzIAGaHd4fhtyhiZhhH78+elCOfj4QeGd6dB33XfaVlT4PMGtlrKsPOnCh3HvDd93coewrtrTEawtF1ZxfhXUv3b8w+BjNrjO5hdRmUbrGqx2bF0JxCDWWHe0ZBlK+ZmQGfVRLFa6T6N1tVUZSvidlBKwpTKv801O8OAAAAAAAAAABghR9CoVrKbxd3XwAAAABJRU5ErkJggg==';
  const now = Date.now();
  return [
    {
      id: 'demo_1',
      sessionId,
      sessionOwnerId: ownerId,
      submittedBy: ownerId,
      fullName: 'សុខ សំណាង',
      gender: 'ប្រុស',
      role: 'ប្រធានផ្នែកបច្ចេកវិទ្យា',
      phone: '012 345 678',
      signature: sampleSig,
      createdAtMs: now - 120000,
      updatedAtMs: now - 120000,
    },
    {
      id: 'demo_2',
      sessionId,
      sessionOwnerId: ownerId,
      submittedBy: ownerId,
      fullName: 'ចាន់ សុភា',
      gender: 'ស្រី',
      role: 'មន្ត្រីរដ្ឋបាល',
      phone: '077 889 900',
      signature: sampleSig,
      createdAtMs: now - 60000,
      updatedAtMs: now - 60000,
    },
  ];
}

export function buildDuplicatedSessionMeta(
  sourceMeta: SessionMeta,
  newSessionId: string,
  ownerUid: string,
  options?: { title?: string; copySuffix?: string; nowMs?: number }
): SessionMeta {
  const now = options?.nowMs ?? Date.now();
  const suffix = options?.copySuffix ?? '(ចម្លង)';
  const baseTitle = (sourceMeta.title || '').trim() || 'បញ្ជីវត្តមានអ្នកចូលរួមកិច្ចប្រជុំ';
  const requestedTitle = (options?.title ?? '').trim();
  const rawTitle = requestedTitle || `${baseTitle} ${suffix}`;
  const sanitized = sanitizeSessionMetaForSave({
    ...sourceMeta,
    id: newSessionId,
    ownerId: ownerUid,
    title: rawTitle.slice(0, BLUEPRINT_LIMITS.TITLE_MAX),
    isPublicCheckIn: false,
    allowParticipantViewList: false,
    checkInOpenAtMs: 0,
    checkInCloseAtMs: 0,
    viewListOpenAtMs: 0,
    viewListCloseAtMs: 0,
    isDeleted: false,
    createdAtMs: now,
    updatedAtMs: now,
  });
  return {
    ...sanitized,
    id: newSessionId,
    ownerId: ownerUid,
    isPublicCheckIn: false,
    allowParticipantViewList: false,
    checkInOpenAtMs: 0,
    checkInCloseAtMs: 0,
    viewListOpenAtMs: 0,
    viewListCloseAtMs: 0,
    isDeleted: false,
    createdAtMs: now,
    updatedAtMs: now,
  };
}

export function buildDuplicatedEntries(
  sourceEntries: readonly AttendanceEntry[],
  newSessionId: string,
  ownerUid: string,
  submittedByUid: string,
  options?: { nowMs?: number }
): AttendanceEntry[] {
  const baseTime = options?.nowMs ?? Date.now();
  const sorted = [...sourceEntries].sort((a, b) => a.createdAtMs - b.createdAtMs);
  return sorted
    .filter((entry) => Boolean((entry.fullName || '').trim()) && Boolean(entry.signature))
    .map((entry, idx) => {
      const rand = Math.random().toString(36).slice(2, 7);
      const id = `entry_${baseTime.toString(36)}_${idx}_${rand}`;
      const ts = baseTime + idx;
      return {
        id,
        sessionId: newSessionId,
        sessionOwnerId: ownerUid,
        submittedBy: submittedByUid,
        fullName: (entry.fullName || '').trim().slice(0, BLUEPRINT_LIMITS.NAME_MAX),
        gender: entry.gender === 'ស្រី' ? 'ស្រី' : 'ប្រុស',
        role: ((entry.role || '').trim() || 'អ្នកចូលរួម').slice(0, BLUEPRINT_LIMITS.ROLE_MAX),
        phone: ((entry.phone || '').trim() || '-').slice(0, BLUEPRINT_LIMITS.PHONE_MAX),
        signature: (entry.signature || '').slice(0, BLUEPRINT_LIMITS.SIGNATURE_MAX),
        createdAtMs: ts,
        updatedAtMs: ts,
      };
    });
}

export function buildDuplicatedPhotos(
  sourcePhotos: readonly AppendixPhoto[],
  newSessionId: string,
  ownerUid: string,
  options?: { nowMs?: number }
): AppendixPhoto[] {
  const baseTime = options?.nowMs ?? Date.now();
  const sorted = [...sourcePhotos].sort((a, b) => a.createdAtMs - b.createdAtMs);
  return sorted
    .filter((photo) => Boolean(photo.dataUrl))
    .map((photo, idx) => {
      const rand = Math.random().toString(36).slice(2, 7);
      const id = `photo_${baseTime.toString(36)}_${idx}_${rand}`;
      return {
        id,
        sessionId: newSessionId,
        ownerId: ownerUid,
        dataUrl: (photo.dataUrl || '').slice(0, BLUEPRINT_LIMITS.PHOTO_DATA_MAX),
        caption: (photo.caption || '').slice(0, BLUEPRINT_LIMITS.CAPTION_MAX),
        createdAtMs: baseTime + idx,
      };
    });
}

