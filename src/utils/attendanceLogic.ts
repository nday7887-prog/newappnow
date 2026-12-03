import type {
  AppendixPhoto,
  AttendanceEntry,
  AttendanceStats,
  Gender,
  GenderFilter,
  RoleSummary,
  SessionMeta,
} from '../types/attendance';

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

export function getDefaultKhmerDate(date: Date = new Date()): string {
  return `ថ្ងៃទី${date.getDate()} ខែ${KHMER_MONTHS[date.getMonth()]} ឆ្នាំ${date.getFullYear()}`;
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

export function validateAttendanceInput(input: {
  fullName: string;
  gender: Gender;
  role: string;
  phone: string;
  signature: string;
}): ValidationResult {
  const fullName = input.fullName.trim();
  const role = input.role.trim();
  const phone = input.phone.trim();

  if (!fullName) {
    return { valid: false, error: 'សូមបញ្ចូលឈ្មោះពេញ!' };
  }
  if (fullName.length > BLUEPRINT_LIMITS.NAME_MAX) {
    return { valid: false, error: `ឈ្មោះពេញមិនត្រូវលើស ${BLUEPRINT_LIMITS.NAME_MAX} តួអក្សរទេ!` };
  }
  if (input.gender !== 'ប្រុស' && input.gender !== 'ស្រី') {
    return { valid: false, error: 'សូមជ្រើសរើសភេទឱ្យបានត្រឹមត្រូវ!' };
  }
  if (!role) {
    return { valid: false, error: 'សូមបញ្ចូលតួនាទី ឬមុខរបរ!' };
  }
  if (role.length > BLUEPRINT_LIMITS.ROLE_MAX) {
    return { valid: false, error: `តួនាទីមិនត្រូវលើស ${BLUEPRINT_LIMITS.ROLE_MAX} តួអក្សរទេ!` };
  }
  if (!phone) {
    return { valid: false, error: 'សូមបញ្ចូលលេខទូរស័ព្ទ!' };
  }
  if (phone.length > BLUEPRINT_LIMITS.PHONE_MAX) {
    return { valid: false, error: `លេខទូរស័ព្ទមិនត្រូវលើស ${BLUEPRINT_LIMITS.PHONE_MAX} តួអក្សរទេ!` };
  }
  if (!input.signature || input.signature.trim().length === 0) {
    return { valid: false, error: 'សូមគូសហត្ថលេខាឌីជីថលជាមុនសិន!' };
  }
  if (input.signature.length > BLUEPRINT_LIMITS.SIGNATURE_MAX) {
    return { valid: false, error: 'ទំហំហត្ថលេខាធំពេក សូមគូសម្តងទៀត!' };
  }
  return { valid: true };
}

export function sanitizeSessionMetaForSave(meta: SessionMeta): SessionMeta {
  const safeTitle = meta.title.trim().slice(0, BLUEPRINT_LIMITS.TITLE_MAX) || 'បញ្ជីវត្តមានអ្នកចូលរួមកិច្ចប្រជុំ';
  return {
    ...meta,
    title: safeTitle,
    date: meta.date.slice(0, BLUEPRINT_LIMITS.DATE_MAX),
    organizerName: meta.organizerName.slice(0, BLUEPRINT_LIMITS.NAME_MAX),
    organizerRole: meta.organizerRole.slice(0, BLUEPRINT_LIMITS.ROLE_MAX),
    organizerSignature: meta.organizerSignature.slice(0, BLUEPRINT_LIMITS.SIGNATURE_MAX),
    meetingReport: meta.meetingReport.slice(0, BLUEPRINT_LIMITS.REPORT_MAX),
  };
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

export function calculateRoleSummaries(entries: readonly AttendanceEntry[]): RoleSummary[] {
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
  return Array.from(map.values()).sort((a, b) => {
    if (b.total !== a.total) return b.total - a.total;
    if (b.female !== a.female) return b.female - a.female;
    return a.role.localeCompare(b.role);
  });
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

export function buildParticipantShareUrl(
  baseHref: string,
  params: {
    sessionId: string;
    title?: string;
    date?: string;
  }
): string {
  const url = new URL(baseHref);
  url.searchParams.set('session', params.sessionId);
  url.searchParams.set('mode', 'participant');
  if (params.title && params.title.trim()) {
    url.searchParams.set('title', params.title.trim().slice(0, 120));
  } else {
    url.searchParams.delete('title');
  }
  if (params.date && params.date.trim()) {
    url.searchParams.set('date', params.date.trim().slice(0, 80));
  } else {
    url.searchParams.delete('date');
  }
  return url.toString();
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

export function buildWordExportHtml(params: {
  meta: SessionMeta;
  entries: readonly AttendanceEntry[];
  photos: readonly AppendixPhoto[];
}): string {
  const { meta, entries, photos } = params;
  const stats = calculateAttendanceStats(entries);
  const roleSummaries = calculateRoleSummaries(entries);
  const title = meta.title || 'បញ្ជីវត្តមាន';
  const dateStr = meta.date || '';

  const rowsHtml = entries
    .map(
      (item, idx) => `
      <tr>
        <td style="border: 1px solid #334155; padding: 6px; text-align: center;">${idx + 1}</td>
        <td style="border: 1px solid #334155; padding: 6px; font-weight: bold;">${escapeHtmlText(item.fullName)}</td>
        <td style="border: 1px solid #334155; padding: 6px; text-align: center;">${escapeHtmlText(item.gender)}</td>
        <td style="border: 1px solid #334155; padding: 6px;">${escapeHtmlText(item.role)}</td>
        <td style="border: 1px solid #334155; padding: 6px; text-align: center;">${escapeHtmlText(item.phone)}</td>
        <td style="border: 1px solid #334155; padding: 4px; text-align: center;">
          <img src="${item.signature}" style="display: block; margin: 0 auto; max-height: 54px; width: auto;" />
        </td>
      </tr>
    `
    )
    .join('');

  const roleSummaryTableHtml =
    roleSummaries.length > 0
      ? `
      <div style="margin-top: 14px;">
        <h3 style="font-size: 11pt; margin: 0 0 6px 0;">សរុបតាមតួនាទី និងមុខរបរ</h3>
        <table style="width: 100%; border-collapse: collapse; font-size: 10pt;">
          <thead>
            <tr style="background-color: #f1f5f9;">
              <th style="border: 1px solid #334155; padding: 6px; width: 45px;">ល.រ</th>
              <th style="border: 1px solid #334155; padding: 6px; text-align: left;">តួនាទី ឬមុខរបរ</th>
              <th style="border: 1px solid #334155; padding: 6px; width: 85px;">ចំនួនសរុប</th>
              <th style="border: 1px solid #334155; padding: 6px; width: 75px;">ប្រុស</th>
              <th style="border: 1px solid #334155; padding: 6px; width: 75px;">ស្រី</th>
            </tr>
          </thead>
          <tbody>
            ${roleSummaries
              .map(
                (r, idx) => `
              <tr>
                <td style="border: 1px solid #334155; padding: 5px; text-align: center;">${idx + 1}</td>
                <td style="border: 1px solid #334155; padding: 5px;">${escapeHtmlText(r.role)}</td>
                <td style="border: 1px solid #334155; padding: 5px; text-align: center; font-weight: bold;">${r.total} នាក់</td>
                <td style="border: 1px solid #334155; padding: 5px; text-align: center;">${r.male} នាក់</td>
                <td style="border: 1px solid #334155; padding: 5px; text-align: center; font-weight: bold;">${r.female} នាក់</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `
      : '';

  const orgName = meta.organizerName.trim();
  const orgRole = meta.organizerRole.trim();
  const orgSigHtml = meta.organizerSignature
    ? `<div style="margin: 6px 0;"><img src="${meta.organizerSignature}" style="display: block; margin: 0 auto; max-height: 60px; width: auto;" /></div>`
    : `<div style="height: 55px;"></div>`;

  const reportText = meta.meetingReport.trim();
  let appendixHtml = '';

  if (reportText || photos.length > 0) {
    let photosTableHtml = '';
    if (photos.length > 0) {
      let photoRows = '';
      for (let i = 0; i < photos.length; i += 2) {
        const p1 = photos[i];
        const p2 = photos[i + 1];
        photoRows += `
          <tr>
            <td style="width: 50%; padding: 8px; text-align: center; vertical-align: top; border: 1px solid #cbd5e1;">
              <img src="${p1.dataUrl}" width="260" height="185" style="display: block; margin: 0 auto 6px auto;" />
              <p style="margin: 0; font-size: 10pt; font-style: italic; color: #334155;">${escapeHtmlText(p1.caption || `រូបភាពទី ${i + 1}`)}</p>
            </td>
            <td style="width: 50%; padding: 8px; text-align: center; vertical-align: top; border: 1px solid #cbd5e1;">
              ${
                p2
                  ? `<img src="${p2.dataUrl}" width="260" height="185" style="display: block; margin: 0 auto 6px auto;" />
                     <p style="margin: 0; font-size: 10pt; font-style: italic; color: #334155;">${escapeHtmlText(p2.caption || `រូបភាពទី ${i + 2}`)}</p>`
                  : ''
              }
            </td>
          </tr>
        `;
      }
      photosTableHtml = `
        <h3 style="font-size: 12pt; margin: 16px 0 8px 0;">ឧបសម្ព័ន្ធរូបភាពសកម្មភាពដំណើរប្រជុំ</h3>
        <table style="width: 100%; border-collapse: collapse;">
          <tbody>${photoRows}</tbody>
        </table>
      `;
    }

    const formattedReport = reportText
      ? `<div style="margin-top: 10px;">
           <h3 style="font-size: 12pt; margin: 0 0 6px 0;">របាយការណ៍សង្ខេបនៃដំណើរការប្រជុំ</h3>
           <p style="font-size: 11pt; line-height: 1.6; white-space: pre-line; margin: 0;">${escapeHtmlText(reportText)}</p>
         </div>`
      : '';

    appendixHtml = `
      <br clear="all" style="page-break-before: always;" />
      <div style="text-align: center; margin-bottom: 14px;">
        <h2 style="font-size: 13.5pt; margin: 0;">របាយការណ៍ និងឧបសម្ព័ន្ធដំណើរប្រជុំ</h2>
      </div>
      ${formattedReport}
      ${photosTableHtml}
      <table style="width: 100%; margin-top: 24px; border: none;">
        <tr>
          <td style="width: 55%;"></td>
          <td style="width: 45%; text-align: center; vertical-align: top;">
            <p style="margin: 0; font-size: 11pt; font-weight: bold;">${orgRole ? `អ្នករៀបចំបញ្ជីវត្តមាន (${escapeHtmlText(orgRole)})` : 'អ្នករៀបចំបញ្ជីវត្តមាន'}</p>
            ${orgSigHtml}
            <p style="margin: 0; font-size: 11pt; font-weight: bold;">${orgName ? escapeHtmlText(orgName) : 'ហត្ថលេខា និងឈ្មោះ'}</p>
          </td>
        </tr>
      </table>
    `;
  }

  return `
    <html xmlns:o="urn:schemas-microsoft-com:office:office"
          xmlns:w="urn:schemas-microsoft-com:office:word"
          xmlns="http://www.w3.org/TR/REC-html40">
    <head>
      <meta charset="UTF-8">
      <title>${escapeHtmlText(title)}</title>
      <style>
        @page { size: A4 portrait; margin: 1.5cm; }
        body { font-family: 'Khmer OS Siemreap', 'Kantumruy Pro', Arial, sans-serif; }
      </style>
    </head>
    <body>
      <div style="text-align: center; margin-bottom: 12px;">
        <p style="font-family: 'Khmer OS Muol Light', 'Moul', serif; font-size: 13pt; margin: 0;">ព្រះរាជាណាចក្រកម្ពុជា</p>
        <p style="font-family: 'Khmer OS Muol Light', 'Moul', serif; font-size: 12pt; margin: 2px 0 10px 0;">ជាតិ សាសនា ព្រះមហាក្សត្រ</p>
      </div>
      <div style="text-align: center; margin-bottom: 14px;">
        <h2 style="margin: 0 0 4px 0; font-size: 14pt;">${escapeHtmlText(title)}</h2>
        <p style="margin: 0; font-size: 11pt; color: #475569;">${escapeHtmlText(dateStr)}</p>
      </div>
      <table style="width: 100%; border-collapse: collapse; font-size: 10.5pt;">
        <thead>
          <tr style="background-color: #e2e8f0;">
            <th style="border: 1px solid #334155; padding: 8px; width: 45px;">ល.រ</th>
            <th style="border: 1px solid #334155; padding: 8px;">ឈ្មោះ</th>
            <th style="border: 1px solid #334155; padding: 8px; width: 65px;">ភេទ</th>
            <th style="border: 1px solid #334155; padding: 8px;">តួនាទី ឬមុខរបរ</th>
            <th style="border: 1px solid #334155; padding: 8px; width: 115px;">លេខទូរស័ព្ទ</th>
            <th style="border: 1px solid #334155; padding: 8px; width: 130px;">ហត្ថលេខា</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>
      <p style="margin-top: 12px; font-size: 10.5pt; font-weight: bold;">
        សរុបអ្នកចូលរួម៖ ${stats.total} នាក់ (ប្រុស៖ ${stats.male} នាក់, ស្រី៖ ${stats.female} នាក់)
      </p>
      ${roleSummaryTableHtml}
      <table style="width: 100%; margin-top: 24px; border: none;">
        <tr>
          <td style="width: 55%;"></td>
          <td style="width: 45%; text-align: center; vertical-align: top;">
            <p style="margin: 0; font-size: 11pt; font-weight: bold;">${orgRole ? `អ្នករៀបចំបញ្ជីវត្តមាន (${escapeHtmlText(orgRole)})` : 'អ្នករៀបចំបញ្ជីវត្តមាន'}</p>
            ${orgSigHtml}
            <p style="margin: 0; font-size: 11pt; font-weight: bold;">${orgName ? escapeHtmlText(orgName) : 'ហត្ថលេខា និងឈ្មោះ'}</p>
          </td>
        </tr>
      </table>
      ${appendixHtml}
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
