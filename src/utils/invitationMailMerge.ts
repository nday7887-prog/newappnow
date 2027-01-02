import type { AttendanceEntry } from '../types/attendance';
import type {
  InvitationLetterData,
  InvitationRecipient,
} from '../types/reportTemplates';
import { generateRecordId } from './attendanceLogic';

export const KHMER_HONORIFIC_PRESETS = [
  '',
  'លោក',
  'លោកស្រី',
  'អ្នកស្រី',
  'កញ្ញា',
  'ឯកឧត្តម',
  'លោកជំទាវ',
  'សាស្ត្រាចារ្យ',
  'បណ្ឌិត',
  'Mr.',
  'Mrs.',
  'Ms.',
  'Dr.',
] as const;

const KNOWN_PREFIXES = [
  'ឯកឧត្តម',
  'លោកជំទាវ',
  'សាស្ត្រាចារ្យ',
  'បណ្ឌិត',
  'លោកស្រី',
  'អ្នកស្រី',
  'កញ្ញា',
  'លោក',
  'Mr.',
  'Mrs.',
  'Ms.',
  'Dr.',
];

export function guessHonorificFromGender(gender: string): string {
  const g = (gender || '').trim().toLowerCase();
  if (g === 'ស្រី' || g === 'female' || g === 'f') return 'លោកស្រី';
  if (g === 'ប្រុស' || g === 'male' || g === 'm') return 'លោក';
  return '';
}

export function normalizeRecipientNameKey(name: string): string {
  let clean = (name || '').trim().replace(/\s+/g, ' ').toLowerCase();
  for (const p of KNOWN_PREFIXES) {
    if (clean.startsWith(p.toLowerCase())) {
      clean = clean.slice(p.length).trim();
      break;
    }
  }
  return clean;
}

/**
 * Format prefix + name cleanly without duplicating an existing honorific prefix.
 */
export function formatRecipientDisplayName(prefix: string, fullName: string): string {
  const cleanName = (fullName || '').trim();
  const cleanPrefix = (prefix || '').trim();
  if (!cleanName) return cleanPrefix;
  if (!cleanPrefix) return cleanName;
  if (KNOWN_PREFIXES.some((p) => cleanName.startsWith(p))) {
    return cleanName;
  }
  return `${cleanPrefix} ${cleanName}`;
}

export function createEmptyRecipient(
  partial?: Partial<InvitationRecipient>
): InvitationRecipient {
  return {
    id: partial?.id || generateRecordId('rcp'),
    prefix: partial?.prefix ?? 'លោក',
    fullName: partial?.fullName ?? '',
    role: partial?.role ?? '',
    organization: partial?.organization ?? '',
    addressOrPhone: partial?.addressOrPhone ?? '',
    selected: partial?.selected ?? true,
  };
}

/**
 * Pull existing attendance entries into the invitation recipient list,
 * skipping duplicate names already present.
 */
export function mergeAttendeesIntoRecipients(
  existing: readonly InvitationRecipient[],
  entries: readonly AttendanceEntry[]
): { recipients: InvitationRecipient[]; addedCount: number } {
  const seenKeys = new Set(
    existing
      .map((r) => normalizeRecipientNameKey(r.fullName))
      .filter((k) => k.length > 0)
  );
  const next: InvitationRecipient[] = [...existing];
  let addedCount = 0;

  for (const entry of entries) {
    const rawName = (entry.fullName || '').trim();
    if (!rawName) continue;
    const key = normalizeRecipientNameKey(rawName);
    if (!key || seenKeys.has(key)) continue;
    seenKeys.add(key);

    next.push(
      createEmptyRecipient({
        prefix: KNOWN_PREFIXES.some((p) => rawName.startsWith(p))
          ? ''
          : guessHonorificFromGender(entry.gender),
        fullName: rawName,
        role: (entry.role || '').trim(),
        organization: '',
        addressOrPhone: (entry.phone || '').trim(),
        selected: true,
      })
    );
    addedCount += 1;
  }

  return { recipients: next, addedCount };
}

/**
 * Return the active recipient list for preview/export.
 * When no recipients are checked/added, falls back seamlessly to the single manual invitee fields.
 */
export function getEffectiveInvitationRecipients(
  data: InvitationLetterData
): InvitationRecipient[] {
  const list = Array.isArray(data.recipients) ? data.recipients : [];
  const selectedNamed = list.filter(
    (r) => r.selected && (r.fullName.trim() || r.role.trim() || r.organization.trim())
  );
  if (selectedNamed.length > 0) {
    return selectedNamed;
  }
  return [
    {
      id: '__single_fallback__',
      prefix: data.inviteePrefix ?? '',
      fullName: data.inviteeName || '',
      role: data.inviteeRole || '',
      organization: '',
      addressOrPhone: '',
      selected: true,
    },
  ];
}

export function splitRowColumnsFromCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

type ColumnRole = 'prefix' | 'fullName' | 'role' | 'organization' | 'addressOrPhone';

function detectColumnRole(header: string): ColumnRole | null {
  const h = (header || '').trim().toLowerCase();
  if (!h) return null;
  if (/^(ងារ|គោរមងារ|prefix|title|salutation|honorific)/.test(h)) return 'prefix';
  if (/(ឈ្មោះ|គោត្តនាម|នាម|full\s*name|name|invitee|recipient)/.test(h)) return 'fullName';
  if (/(តួនាទី|ឋានៈ|មុខងារ|role|position|rank|job)/.test(h)) return 'role';
  if (/(អង្គភាព|ស្ថាប័ន|សាលា|ក្រសួង|org|organization|institution|school|department)/.test(h)) {
    return 'organization';
  }
  if (/(អាសយដ្ឋាន|អាស័យដ្ឋាន|ទីតាំង|ទូរស័ព្ទ|លេខ|address|phone|tel|contact)/.test(h)) {
    return 'addressOrPhone';
  }
  return null;
}

function cellValueToString(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'string') return val.trim();
  if (typeof val === 'number' || typeof val === 'boolean') return String(val).trim();
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    if (Array.isArray(obj.richText)) {
      return obj.richText
        .map((part) => (part && typeof part === 'object' ? String((part as { text?: unknown }).text || '') : ''))
        .join('')
        .trim();
    }
    if ('text' in obj && typeof obj.text === 'string') return obj.text.trim();
    if ('result' in obj && obj.result !== undefined) return cellValueToString(obj.result);
  }
  return String(val).trim();
}

/**
 * Pure row-matrix parser shared between ExcelJS (.xlsx) and CSV imports.
 */
export function parseRecipientRowsMatrix(rows: readonly (readonly string[])[]): InvitationRecipient[] {
  const nonEmpty = rows.filter((row) => row.some((c) => (c || '').trim().length > 0));
  if (nonEmpty.length === 0) return [];

  const firstRow = nonEmpty[0];
  const headerMap: Partial<Record<ColumnRole, number>> = {};
  let detectedHeaders = 0;

  firstRow.forEach((cell, idx) => {
    const role = detectColumnRole(cell);
    if (role && headerMap[role] === undefined) {
      headerMap[role] = idx;
      detectedHeaders += 1;
    }
  });

  // If the first row contains recognizable header names, skip it and map columns by header
  const hasHeaderRow = detectedHeaders >= 1;
  const dataRows = hasHeaderRow ? nonEmpty.slice(1) : nonEmpty;

  const colIdx = {
    prefix: hasHeaderRow ? headerMap.prefix : 0,
    fullName: hasHeaderRow ? (headerMap.fullName ?? (headerMap.prefix !== undefined ? 1 : 0)) : 1,
    role: hasHeaderRow ? headerMap.role : 2,
    organization: hasHeaderRow ? headerMap.organization : 3,
    addressOrPhone: hasHeaderRow ? headerMap.addressOrPhone : 4,
  };

  // Handle single-column plain name list gracefully
  const isSingleColNoHeader = !hasHeaderRow && nonEmpty.every((r) => r.filter((c) => c.trim()).length <= 1);
  if (isSingleColNoHeader) {
    colIdx.prefix = undefined;
    colIdx.fullName = 0;
    colIdx.role = undefined;
    colIdx.organization = undefined;
    colIdx.addressOrPhone = undefined;
  }

  const parsed: InvitationRecipient[] = [];
  for (const row of dataRows) {
    const getCol = (idx: number | undefined) => (idx !== undefined ? (row[idx] || '').trim() : '');
    const fullName = getCol(colIdx.fullName);
    const role = getCol(colIdx.role);
    const organization = getCol(colIdx.organization);
    const addressOrPhone = getCol(colIdx.addressOrPhone);
    const prefix = getCol(colIdx.prefix);

    if (!fullName && !role && !organization) continue;
    parsed.push(
      createEmptyRecipient({
        prefix,
        fullName,
        role,
        organization,
        addressOrPhone,
        selected: true,
      })
    );
  }
  return parsed;
}

export async function parseRecipientsFromFile(file: File): Promise<InvitationRecipient[]> {
  const nameLower = (file.name || '').toLowerCase();

  if (nameLower.endsWith('.csv') || nameLower.endsWith('.txt')) {
    const rawText = await file.text();
    const cleaned = rawText.replace(/^\uFEFF/, '');
    const lines = cleaned
      .split(/\r?\n/)
      .map((l) => l.trimEnd())
      .filter((l) => l.trim().length > 0);
    const matrix = lines.map((l) => splitRowColumnsFromCsvLine(l));
    return parseRecipientRowsMatrix(matrix);
  }

  const buffer = await file.arrayBuffer();
  const { default: ExcelJS } = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);

  const sheet = workbook.worksheets[0];
  if (!sheet) return [];

  const matrix: string[][] = [];
  sheet.eachRow({ includeEmpty: false }, (row) => {
    const values = Array.isArray(row.values) ? row.values : [];
    // exceljs row.values is 1-indexed
    const rowStrings: string[] = [];
    for (let c = 1; c < values.length; c += 1) {
      rowStrings.push(cellValueToString(values[c]));
    }
    matrix.push(rowStrings);
  });

  return parseRecipientRowsMatrix(matrix);
}

export async function downloadInvitationRecipientsExcelTemplate(): Promise<void> {
  const { default: ExcelJS } = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Mail Merge Recipients');

  sheet.columns = [
    { header: 'ងារ / Prefix', key: 'prefix', width: 16 },
    { header: 'ឈ្មោះពេញ / Full Name', key: 'fullName', width: 28 },
    { header: 'តួនាទី / Role', key: 'role', width: 24 },
    { header: 'អង្គភាព / Organization', key: 'organization', width: 30 },
    { header: 'អាសយដ្ឋាន ឬ ទូរស័ព្ទ / Address or Phone', key: 'addressOrPhone', width: 30 },
  ];

  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF4338CA' },
  };
  headerRow.alignment = { vertical: 'middle', horizontal: 'center' };
  headerRow.height = 24;

  sheet.addRow({
    prefix: 'លោក',
    fullName: 'សុខ សំណាង',
    role: 'នាយកសាលា',
    organization: 'សាលាបឋមសិក្សា...',
    addressOrPhone: '012 345 678',
  });
  sheet.addRow({
    prefix: 'លោកស្រី',
    fullName: 'ចាន់ ធីតា',
    role: 'គ្រូបង្រៀន',
    organization: 'វិទ្យាល័យ...',
    addressOrPhone: 'ភ្នំពេញ / 098 765 432',
  });

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'invitation_mail_merge_template.xlsx';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
