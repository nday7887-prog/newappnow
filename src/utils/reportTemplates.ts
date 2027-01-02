import type {
  AppLanguage,
  AppendixPhoto,
  AttendanceEntry,
  RoleSortConfig,
  SessionMeta,
} from '../types/attendance';
import type {
  BuiltInReportTemplateId,
  CustomTableRow,
  IndividualReportData,
  InvitationLetterData,
  MeetingMinutesData,
  MissionReportData,
  PeriodicSummaryData,
  ReportTemplateSchema,
  SessionReportTemplatesState,
  TemplateFieldValueMap,
} from '../types/reportTemplates';
import {
  calculateAttendanceStats,
  calculateRoleSummaries,
  escapeHtmlText,
  generateRecordId,
  getReportEnglishRolesMap,
  toKhmerDigits,
} from './attendanceLogic';
import { getLocalizedRoleLabel } from './i18n';
import {
  formatRecipientDisplayName,
  getEffectiveInvitationRecipients,
} from './invitationMailMerge';

const STORAGE_PREFIX = 'khmer_attendance_v3_';

function normalizeScope(scopeUid?: string | null): string {
  const clean = (scopeUid || 'guest').trim();
  return clean.replace(/[^a-zA-Z0-9_-]/g, '_') || 'guest';
}

export const BUILT_IN_REPORT_TEMPLATE_OPTIONS: ReadonlyArray<{
  id: BuiltInReportTemplateId;
  nameKm: string;
  nameEn: string;
  shortKm: string;
  shortEn: string;
  descKm: string;
  descEn: string;
}> = [
  {
    id: 'standard_workshop',
    nameKm: 'របាយការណ៍វគ្គ/កិច្ចប្រជុំ (I–IX)',
    nameEn: 'Workshop / Meeting Report (I–IX)',
    shortKm: 'I–IX',
    shortEn: 'I–IX',
    descKm: 'ទម្រង់របាយការណ៍ផ្លូវការ I–IX ភ្ជាប់សមាសភាព និងរូបភាពឧបសម្ព័ន្ធ',
    descEn: 'Standard official report with sections I–IX, composition & photos',
  },
  {
    id: 'meeting_minutes',
    nameKm: 'កំណត់ហេតុអង្គប្រជុំ',
    nameEn: 'Meeting Minutes',
    shortKm: 'កំណត់ហេតុ',
    shortEn: 'Minutes',
    descKm: 'កត់ត្រាវត្តមាន អវត្តមាន របៀបវារៈ ដំណើរការ និងសេចក្តីសម្រេច',
    descEn: 'Attendees, absentees, agenda, discussion & decisions',
  },
  {
    id: 'mission_report',
    nameKm: 'របាយការណ៍បេសកកម្ម ឬ ទស្សនកិច្ច',
    nameEn: 'Mission / Visit Report',
    shortKm: 'បេសកកម្ម',
    shortEn: 'Mission',
    descKm: 'យោងលិខិតបេសកកម្ម ក្រុមប្រតិភូ រយៈពេល និងលទ្ធផលទទួលបាន',
    descEn: 'Mission letter reference, delegation leader, duration & outcomes',
  },
  {
    id: 'invitation_letter',
    nameKm: 'លិខិតអញ្ជើញ',
    nameEn: 'Invitation Letter',
    shortKm: 'លិខិតអញ្ជើញ',
    shortEn: 'Invitation',
    descKm: 'លិខិតអញ្ជើញចូលរួមប្រជុំ មានរបៀបវារៈ កាលបរិច្ឆេទ និងទីកន្លែង',
    descEn: 'Formal meeting invitation with agenda, date/time & venue',
  },
  {
    id: 'individual_report',
    nameKm: 'របាយការណ៍ផ្ទាល់ខ្លួន',
    nameEn: 'Individual Staff Report',
    shortKm: 'ផ្ទាល់ខ្លួន',
    shortEn: 'Individual',
    descKm: 'តារាងសង្ខេបសកម្មភាពអនុវត្ត សកម្មភាពបន្ត និងសំណូមពរ',
    descEn: 'Structured 3-column table of implemented, next & suggested items',
  },
  {
    id: 'periodic_summary',
    nameKm: 'របាយការណ៍បូកសរុប (ខែ/ត្រីមាស/ឆ្នាំ)',
    nameEn: 'Monthly / Quarterly / Annual Summary',
    shortKm: 'បូកសរុប',
    shortEn: 'Summary',
    descKm: 'បូកសរុបការងារជំនាញ ការងាររួម ទិសដៅ និងសំណូមពរ (I–IV)',
    descEn: 'Periodic summary of specialized, general, plan & suggestions (I–IV)',
  },
];

export function isBuiltInTemplateId(id: string): id is BuiltInReportTemplateId {
  return BUILT_IN_REPORT_TEMPLATE_OPTIONS.some((o) => o.id === id);
}

export function createDefaultMeetingMinutesData(meta?: Partial<SessionMeta>): MeetingMinutesData {
  return {
    topic: meta?.reportTitle || meta?.title || '',
    openingDateTimeLocation: meta?.reportLocation
      ? `${meta.date ? meta.date + ' ' : ''}នៅ ${meta.reportLocation}`
      : meta?.date || '',
    meetingSubject: meta?.reportTitle || meta?.title || '',
    presidedBy: '',
    attendees: '',
    autoSyncAttendees: true,
    leaderLine: '',
    leaderRole: '',
    absentees: [{ id: generateRecordId('abs'), name: '', role: '', reason: '' }],
    agenda: '១- \n២- \n៣- ',
    discussion: '',
    decisions: '',
    closingLine: 'ក្នុងបរិយាកាសរីករាយ សម័យប្រជុំបានបញ្ចប់នៅម៉ោង .............. ថ្ងៃខែឆ្នាំដដែល ។',
    datePlace: meta?.reportSolarDate || '',
    leftSigTitle: 'ប្រធានអង្គប្រជុំ',
    rightSigTitle: 'លេខាធិការអង្គប្រជុំ',
  };
}

export function createDefaultMissionReportData(meta?: Partial<SessionMeta>): MissionReportData {
  return {
    topic: meta?.reportTitle || meta?.title || '',
    missionRefOrg: '',
    missionRefDate: '',
    delegationLeader: '',
    location: meta?.reportLocation || '',
    duration: '',
    startDate: meta?.date || '',
    outcomes: '',
    closingRecipient: '',
    datePlace: meta?.reportSolarDate || '',
    leftSigTitle: 'ប្រធានក្រុមប្រតិភូ',
    rightSigTitle: 'អ្នករាយការណ៍',
  };
}

export function createDefaultInvitationLetterData(
  meta?: Partial<SessionMeta>
): InvitationLetterData {
  return {
    institutionHeader: meta?.institutionHeader || '',
    inviterTitle: '',
    inviteePrefix: 'លោក',
    inviteeName: '',
    inviteeRole: '',
    purpose: meta?.reportTitle || meta?.title || '',
    agenda: '១- \n២- \n៣- \n៤- ',
    dateTime: meta?.date || '',
    venueAddress: meta?.reportLocation || '',
    datePlace: meta?.reportSolarDate || '',
    signatureFooter: 'ហត្ថលេខា ឈ្មោះ និង ត្រា',
    recipients: [],
    outputMode: 'letters',
    envelopeSize: 'a4_fold',
    envelopeSalutation: 'គោរពជូន',
    envelopeSenderText: '',
  };
}

export function createDefaultIndividualReportData(
  meta?: Partial<SessionMeta>
): IndividualReportData {
  return {
    periodMonth: '',
    periodYear: toKhmerDigits(new Date().getFullYear()),
    staffName: meta?.organizerName || '',
    staffRole: meta?.organizerRole || '',
    rows: {
      implemented: [
        { id: generateRecordId('ind'), date: '', activity: '', result: '' },
        { id: generateRecordId('ind'), date: '', activity: '', result: '' },
      ],
      nextActions: [
        { id: generateRecordId('ind'), date: '', activity: '', result: '' },
        { id: generateRecordId('ind'), date: '', activity: '', result: '' },
      ],
      suggestions: [{ id: generateRecordId('ind'), date: '', activity: '', result: '' }],
    },
    datePlace: meta?.reportSolarDate || '',
    signatureFooter: 'ហត្ថលេខា និង ឈ្មោះ',
  };
}

export function createDefaultPeriodicSummaryData(
  meta?: Partial<SessionMeta>
): PeriodicSummaryData {
  return {
    institutionHeader: meta?.institutionHeader || '',
    periodLabel: 'ខែ',
    yearLabel: toKhmerDigits(new Date().getFullYear()),
    specializedActivities: '១- \n២- \n៣- ',
    generalActivities: '១- \n២- \n៣- ',
    actionPlan: '១- \n២- \n៣- ',
    suggestions: '១- \n២- \n៣- ',
    datePlace: meta?.reportSolarDate || '',
    leftSigTitle: 'ប្រធាន',
    rightSigTitle: 'អ្នកធ្វើរបាយការណ៍',
  };
}

export function createDefaultSessionReportTemplatesState(
  meta?: Partial<SessionMeta>
): SessionReportTemplatesState {
  return {
    activeTemplateId: 'standard_workshop',
    meetingMinutes: createDefaultMeetingMinutesData(meta),
    missionReport: createDefaultMissionReportData(meta),
    invitationLetter: createDefaultInvitationLetterData(meta),
    individualReport: createDefaultIndividualReportData(meta),
    periodicSummary: createDefaultPeriodicSummaryData(meta),
    customDataByTemplateId: {},
  };
}

export function createEmptyCustomTemplateSchema(name = ''): ReportTemplateSchema {
  return {
    id: generateRecordId('tpl'),
    name,
    description: '',
    isBuiltIn: false,
    docTitle: name || 'របាយការណ៍',
    subtitlePrefix: 'ស្តីអំពី',
    showNationHeader: true,
    showInstitutionHeader: true,
    includeComposition: false,
    includePhotos: true,
    showLeftSignature: true,
    leftSigHeader: 'បានឃើញ និង ឯកភាព',
    leftSigTitle: 'ប្រធានអង្គភាព',
    leftSigFooter: 'ហត្ថលេខា និងឈ្មោះ',
    rightSigTitle: 'អ្នកធ្វើរបាយការណ៍',
    rightSigFooter: 'ហត្ថលេខា និងឈ្មោះ',
    fields: [
      {
        id: generateRecordId('fld'),
        label: 'I. ខ្លឹមសារសង្ខេប',
        type: 'textarea',
        placeholder: 'បញ្ចូលខ្លឹមសារ...',
      },
      {
        id: generateRecordId('fld'),
        label: 'II. លទ្ធផលសម្រេចបាន',
        type: 'list',
        placeholder: '១- \n២- \n៣- ',
      },
    ],
    updatedAtMs: Date.now(),
  };
}

export function loadLocalCustomReportTemplates(
  scopeUid?: string | null
): ReportTemplateSchema[] {
  if (typeof window === 'undefined') return [];
  const scope = normalizeScope(scopeUid);
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${scope}_custom_report_templates`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is ReportTemplateSchema =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        Array.isArray(item.fields)
    );
  } catch {
    return [];
  }
}

export function saveLocalCustomReportTemplates(
  templates: readonly ReportTemplateSchema[],
  scopeUid?: string | null
): void {
  if (typeof window === 'undefined') return;
  const scope = normalizeScope(scopeUid);
  try {
    window.localStorage.setItem(
      `${STORAGE_PREFIX}${scope}_custom_report_templates`,
      JSON.stringify(templates)
    );
  } catch {
    // Ignore storage quota issues
  }
}

export function loadLocalSessionTemplateState(
  sessionId: string,
  scopeUid?: string | null,
  metaFallback?: Partial<SessionMeta>
): SessionReportTemplatesState {
  const defaults = createDefaultSessionReportTemplatesState(metaFallback);
  if (typeof window === 'undefined' || !sessionId) return defaults;
  const scope = normalizeScope(scopeUid);
  try {
    const raw = window.localStorage.getItem(
      `${STORAGE_PREFIX}${scope}_report_tpl_state_${sessionId}`
    );
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<SessionReportTemplatesState>;
    return {
      activeTemplateId:
        typeof parsed.activeTemplateId === 'string' && parsed.activeTemplateId.trim()
          ? parsed.activeTemplateId
          : 'standard_workshop',
      meetingMinutes: {
        ...defaults.meetingMinutes,
        ...(parsed.meetingMinutes || {}),
        absentees:
          Array.isArray(parsed.meetingMinutes?.absentees) &&
          parsed.meetingMinutes.absentees.length > 0
            ? parsed.meetingMinutes.absentees
            : defaults.meetingMinutes.absentees,
      },
      missionReport: { ...defaults.missionReport, ...(parsed.missionReport || {}) },
      invitationLetter: {
        ...defaults.invitationLetter,
        ...(parsed.invitationLetter || {}),
        recipients: Array.isArray(parsed.invitationLetter?.recipients)
          ? parsed.invitationLetter.recipients
              .filter((r) => r && typeof r === 'object')
              .map((r) => ({
                id: typeof r.id === 'string' && r.id ? r.id : generateRecordId('rcp'),
                prefix: typeof r.prefix === 'string' ? r.prefix : '',
                fullName: typeof r.fullName === 'string' ? r.fullName : '',
                role: typeof r.role === 'string' ? r.role : '',
                organization: typeof r.organization === 'string' ? r.organization : '',
                addressOrPhone: typeof r.addressOrPhone === 'string' ? r.addressOrPhone : '',
                selected: r.selected !== false,
              }))
          : [],
      },
      individualReport: {
        ...defaults.individualReport,
        ...(parsed.individualReport || {}),
        rows: {
          implemented:
            Array.isArray(parsed.individualReport?.rows?.implemented) &&
            parsed.individualReport.rows.implemented.length > 0
              ? parsed.individualReport.rows.implemented
              : defaults.individualReport.rows.implemented,
          nextActions:
            Array.isArray(parsed.individualReport?.rows?.nextActions) &&
            parsed.individualReport.rows.nextActions.length > 0
              ? parsed.individualReport.rows.nextActions
              : defaults.individualReport.rows.nextActions,
          suggestions:
            Array.isArray(parsed.individualReport?.rows?.suggestions) &&
            parsed.individualReport.rows.suggestions.length > 0
              ? parsed.individualReport.rows.suggestions
              : defaults.individualReport.rows.suggestions,
        },
      },
      periodicSummary: { ...defaults.periodicSummary, ...(parsed.periodicSummary || {}) },
      customDataByTemplateId:
        parsed.customDataByTemplateId && typeof parsed.customDataByTemplateId === 'object'
          ? parsed.customDataByTemplateId
          : {},
    };
  } catch {
    return defaults;
  }
}

export function saveLocalSessionTemplateState(
  sessionId: string,
  state: SessionReportTemplatesState,
  scopeUid?: string | null
): void {
  if (typeof window === 'undefined' || !sessionId) return;
  const scope = normalizeScope(scopeUid);
  try {
    window.localStorage.setItem(
      `${STORAGE_PREFIX}${scope}_report_tpl_state_${sessionId}`,
      JSON.stringify(state)
    );
  } catch {
    // Ignore storage quota issues
  }
}

export function formatAttendeesFromEntries(
  entries: readonly AttendanceEntry[],
  language: AppLanguage = 'km'
): string {
  if (entries.length === 0) return '';
  return entries
    .map((entry, idx) => {
      const no = language === 'en' ? `${idx + 1}.` : `${toKhmerDigits(idx + 1)}-`;
      const name = entry.fullName.trim();
      const role = entry.role.trim();
      if (role) {
        return language === 'en' ? `${no} ${name} (${role})` : `${no} ${name} ជា ${role}`;
      }
      return `${no} ${name}`;
    })
    .join('\n');
}

export function formatCompositionSummaryText(
  entries: readonly AttendanceEntry[],
  roleSortConfig?: RoleSortConfig,
  language: AppLanguage = 'km',
  enRolesMap?: Record<string, string>
): string {
  if (entries.length === 0) return '';
  const isEn = language === 'en';
  const fmt = (n: number) => (isEn ? String(n) : toKhmerDigits(n));
  const stats = calculateAttendanceStats(entries);
  const roles = calculateRoleSummaries(entries, roleSortConfig);

  const header = isEn
    ? `Total: ${fmt(stats.total)} participants (Female: ${fmt(stats.female)}, Male: ${fmt(stats.male)})`
    : `សរុបរួមចំនួន ${fmt(stats.total)} នាក់ (ស្រី ${fmt(stats.female)} នាក់, ប្រុស ${fmt(stats.male)} នាក់)៖`;

  const lines = roles.map((r) => {
    const label = getLocalizedRoleLabel(r.role, language, enRolesMap);
    return isEn
      ? `− ${label}: ${fmt(r.total)} (Female: ${fmt(r.female)})`
      : `− ${label}៖ សរុប ${fmt(r.total)} នាក់ (ស្រី ${fmt(r.female)} នាក់)`;
  });

  return [header, ...lines].join('\n');
}

const ROMAN_LIST = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

export function computePeriodicSectionNumbers(data: PeriodicSummaryData): {
  specializedActivities: string | null;
  generalActivities: string | null;
  actionPlan: string | null;
  suggestions: string | null;
} {
  let idx = 0;
  const next = () => ROMAN_LIST[idx++] || String(idx);
  const hasContent = (txt: string) =>
    txt
      .split('\n')
      .map((l) => l.replace(/^[0-9០-៩]+[\-.]\s*/, '').trim())
      .some((l) => l.length > 0);

  return {
    specializedActivities: hasContent(data.specializedActivities) ? next() : null,
    generalActivities: hasContent(data.generalActivities) ? next() : null,
    actionPlan: hasContent(data.actionPlan) ? next() : null,
    suggestions: hasContent(data.suggestions) ? next() : null,
  };
}

export function hasNonStandardTemplateContent(
  state: SessionReportTemplatesState,
  customTemplates: readonly ReportTemplateSchema[]
): boolean {
  const id = state.activeTemplateId;
  if (id === 'standard_workshop') return false;
  if (id === 'meeting_minutes') {
    const d = state.meetingMinutes;
    return Boolean(
      d.topic.trim() ||
        d.meetingSubject.trim() ||
        d.presidedBy.trim() ||
        d.attendees.trim() ||
        d.discussion.trim() ||
        d.decisions.trim()
    );
  }
  if (id === 'mission_report') {
    const d = state.missionReport;
    return Boolean(
      d.topic.trim() ||
        d.missionRefOrg.trim() ||
        d.delegationLeader.trim() ||
        d.location.trim() ||
        d.outcomes.trim()
    );
  }
  if (id === 'invitation_letter') {
    const d = state.invitationLetter;
    const hasRecipients = Array.isArray(d.recipients) && d.recipients.some((r) => r.fullName.trim());
    return Boolean(
      d.inviterTitle.trim() ||
        d.inviteeName.trim() ||
        hasRecipients ||
        d.purpose.trim() ||
        d.venueAddress.trim() ||
        d.dateTime.trim()
    );
  }
  if (id === 'individual_report') {
    const d = state.individualReport;
    const anyRow = [
      ...d.rows.implemented,
      ...d.rows.nextActions,
      ...d.rows.suggestions,
    ].some((r) => r.date.trim() || r.activity.trim() || r.result.trim());
    return Boolean(d.staffName.trim() || d.staffRole.trim() || anyRow);
  }
  if (id === 'periodic_summary') {
    const d = state.periodicSummary;
    const nums = computePeriodicSectionNumbers(d);
    return Boolean(
      nums.specializedActivities ||
        nums.generalActivities ||
        nums.actionPlan ||
        nums.suggestions
    );
  }
  const tpl = customTemplates.find((t) => t.id === id);
  if (!tpl) return false;
  const values = state.customDataByTemplateId[id] || {};
  return Object.values(values).some((v) =>
    typeof v === 'string'
      ? v.trim().length > 0
      : Array.isArray(v) && v.some((row) => Object.values(row).some((c) => c.trim().length > 0))
  );
}

function linesToHtml(text: string): string {
  const lines = text
    .split('\n')
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);
  if (lines.length === 0) return '';
  return lines
    .map((line) => `<p style="margin: 2px 0 2px 18px; line-height: 1.65;">${escapeHtmlText(line)}</p>`)
    .join('');
}

function dotted(val: string, fallback = '....................................'): string {
  return val.trim() ? escapeHtmlText(val.trim()) : fallback;
}

export function buildTemplateWordExportHtml(params: {
  meta: SessionMeta;
  entries: readonly AttendanceEntry[];
  photos: readonly AppendixPhoto[];
  language?: AppLanguage;
  roleSortConfig?: RoleSortConfig;
  templateState: SessionReportTemplatesState;
  customTemplates: readonly ReportTemplateSchema[];
}): string {
  const {
    meta,
    entries,
    photos,
    language = 'km',
    roleSortConfig,
    templateState,
    customTemplates,
  } = params;
  const isEn = language === 'en';
  const bodyFont = isEn
    ? "'Times New Roman', 'Battambang', Arial, sans-serif"
    : "'Khmer OS Battambang', 'Battambang', sans-serif";
  const headingFont = isEn
    ? "'Times New Roman', Georgia, serif"
    : "'Khmer OS Muol Light', 'Moul', serif";
  const formatNum = (val: number) => (isEn ? String(val) : toKhmerDigits(val));
  const enRolesMap = isEn ? getReportEnglishRolesMap(meta) : undefined;
  const stats = calculateAttendanceStats(entries);
  const roleSummaries = calculateRoleSummaries(entries, roleSortConfig);

  const nationHeader = `
    <div style="text-align: center; font-family: ${headingFont}; line-height: 1.55;">
      <p style="margin: 0; font-size: 12pt;">${isEn ? 'KINGDOM OF CAMBODIA' : 'ព្រះរាជាណាចក្រកម្ពុជា'}</p>
      <p style="margin: 0; font-size: 11pt; text-decoration: underline;">${isEn ? 'NATION RELIGION KING' : 'ជាតិ សាសនា ព្រះមហាក្សត្រ'}</p>
    </div>
  `;

  const approvalSigImg = meta.reportApprovalSignature
    ? `<div style="height:60px;margin:4px 0 6px 0;text-align:center;"><img src="${meta.reportApprovalSignature}" style="display:block;margin:0 auto;max-height:54px;max-width:210px;" /></div>`
    : `<div style="height:60px;margin:4px 0 6px 0;"></div>`;
  const reporterSigImg = meta.organizerSignature
    ? `<div style="height:60px;margin:4px 0 6px 0;text-align:center;"><img src="${meta.organizerSignature}" style="display:block;margin:0 auto;max-height:54px;max-width:210px;" /></div>`
    : `<div style="height:60px;margin:4px 0 6px 0;"></div>`;

  const buildSigNameBlock = (nameText: string, sigImgHtml: string) => `
    <table style="width:180px;margin:0 auto;border-collapse:collapse;border:none;">
      <tr>
        <td colspan="2" style="text-align:center;vertical-align:middle;border:none;padding:0;">${sigImgHtml}</td>
      </tr>
      <tr>
        <td style="width:66.667%;border:none;padding:0;"></td>
        <td style="width:33.333%;white-space:nowrap;text-align:left;vertical-align:top;border:none;padding:0;font-family:${headingFont};font-size:10pt;${isEn ? 'font-weight:bold;' : 'font-weight:normal;'}line-height:1.5;">${escapeHtmlText(nameText)}</td>
      </tr>
    </table>
  `;

  const dualSignatures = (opts: {
    leftHeader?: string;
    leftTitle: string;
    leftFooter?: string;
    datePlace: string;
    rightTitle: string;
    rightFooter?: string;
  }) => `
    <table style="width: 100%; border-collapse: collapse; margin-top: 22px; font-family: ${bodyFont}; font-size: 10.5pt;">
      <tr>
        <td style="width: 48%; text-align: center; vertical-align: top;">
          <p style="margin: 0; font-weight: bold;">${escapeHtmlText(opts.leftHeader || 'បានឃើញ និង ឯកភាព')}</p>
          <p style="margin: 2px 0;">${escapeHtmlText(opts.leftTitle)}</p>
          ${buildSigNameBlock(meta.reportApprovalName || opts.leftFooter || 'ហត្ថលេខា និងឈ្មោះ', approvalSigImg)}
        </td>
        <td style="width: 4%;"></td>
        <td style="width: 48%; text-align: center; vertical-align: top;">
          <p style="margin: 0;">${dotted(opts.datePlace, '......... ថ្ងៃទី ........ ខែ ........ ឆ្នាំ ........')}</p>
          <p style="margin: 2px 0; font-weight: bold;">${escapeHtmlText(opts.rightTitle)}</p>
          ${buildSigNameBlock(meta.organizerName || opts.rightFooter || 'ហត្ថលេខា និងឈ្មោះ', reporterSigImg)}
        </td>
      </tr>
    </table>
  `;

  const rightOnlySignature = (datePlace: string, footer: string) => `
    <table style="width: 100%; border-collapse: collapse; margin-top: 22px; font-family: ${bodyFont}; font-size: 10.5pt;">
      <tr>
        <td style="width: 48%;"></td>
        <td style="width: 52%; text-align: center; vertical-align: top;">
          <p style="margin: 0;">${dotted(datePlace, 'ធ្វើនៅ ......... ថ្ងៃទី ........ ខែ ........ ឆ្នាំ ........')}</p>
          ${buildSigNameBlock(meta.organizerName || footer, reporterSigImg)}
        </td>
      </tr>
    </table>
  `;

  const photosHtml = (showPhotos: boolean) => {
    if (!showPhotos || photos.length === 0) return '';
    const rows: string[] = [];
    for (let i = 0; i < photos.length; i += 2) {
      const p1 = photos[i];
      const p2 = photos[i + 1];
      rows.push(`
        <tr>
          <td style="width: 50%; padding: 6px; border: 1px solid #94a3b8; text-align: center; vertical-align: top;">
            <img src="${p1.dataUrl}" style="max-width: 100%; max-height: 190px;" />
            <p style="margin: 4px 0 0; font-size: 9.5pt;">${escapeHtmlText(p1.caption || '')}</p>
          </td>
          <td style="width: 50%; padding: 6px; border: 1px solid #94a3b8; text-align: center; vertical-align: top;">
            ${
              p2
                ? `<img src="${p2.dataUrl}" style="max-width: 100%; max-height: 190px;" />
                   <p style="margin: 4px 0 0; font-size: 9.5pt;">${escapeHtmlText(p2.caption || '')}</p>`
                : ''
            }
          </td>
        </tr>
      `);
    }
    return `
      <div style="page-break-before: always; margin-top: 20px;">
        <p style="text-align: center; font-family: ${headingFont}; font-size: 12pt; margin: 0 0 10px;">
          ${isEn ? 'PHOTO APPENDIX' : 'ឧបសម្ព័ន្ធរូបភាពសកម្មភាព'}
        </p>
        <table style="width: 100%; border-collapse: collapse;">${rows.join('')}</table>
      </div>
    `;
  };

  let bodyHtml = '';
  const id = templateState.activeTemplateId;

  if (id === 'meeting_minutes') {
    const d = templateState.meetingMinutes;
    const absRows = d.absentees
      .filter((a) => a.name.trim() || a.role.trim() || a.reason.trim())
      .map(
        (a, idx) =>
          `<p style="margin: 2px 0 2px 24px;">${toKhmerDigits(idx + 1)}- លោក ${dotted(a.name, '................')} ជា ${dotted(a.role, '................')} មូលហេតុ ${dotted(a.reason, '................')}</p>`
      )
      .join('');
    bodyHtml = `
      ${nationHeader}
      <p style="text-align: center; font-family: ${headingFont}; font-size: 12pt; margin: 14px 0 4px;">កំណត់ហេតុអង្គប្រជុំ</p>
      <p style="text-align: center; font-family: ${bodyFont}; font-size: 11pt; margin: 0 0 14px;">ស្តីអំពី ${dotted(d.topic)}</p>
      <p style="margin: 4px 0; text-indent: 24px;">${dotted(d.openingDateTimeLocation, 'ឆ្នាំ......... ខែ......... ថ្ងៃទី......... វេលាម៉ោង......... នៅ.........')}</p>
      <p style="margin: 4px 0;">មានបើកកិច្ចប្រជុំពិភាក្សាស្តីពី ${dotted(d.meetingSubject)}</p>
      <p style="margin: 4px 0;">ក្រោមអធិបតីភាព ${dotted(d.presidedBy)} ។</p>
      <p style="margin: 8px 0 2px; font-weight: bold;">បានអញ្ជើញចូលរួមប្រជុំមាន៖</p>
      ${d.attendees.trim() ? linesToHtml(d.attendees) : '<p style="margin: 2px 0 2px 24px;">........................................................................................</p>'}
      ${d.leaderLine.trim() ? `<p style="margin: 4px 0;">លោក ${dotted(d.leaderLine)} ជា ${dotted(d.leaderRole)}</p>` : ''}
      <p style="margin: 8px 0 2px; font-weight: bold;">អវត្តមានមិនបានចូលរួមប្រជុំ៖</p>
      ${absRows || '<p style="margin: 2px 0 2px 24px;">១- គ្មាន</p>'}
      <p style="margin: 8px 0 2px; font-weight: bold;">របៀបវារៈអង្គប្រជុំ៖</p>
      ${linesToHtml(d.agenda)}
      <p style="margin: 8px 0 2px; font-weight: bold;">បន្ទាប់ពីបានជួបជុំគ្នាហើយ ប្រធានអង្គប្រជុំបើកសម័យប្រជុំតាមរបៀបវារៈបន្តបន្ទាប់៖</p>
      ${d.discussion.trim() ? linesToHtml(d.discussion) : '<p style="margin: 2px 0 2px 24px;">........................................................................................</p>'}
      <p style="margin: 8px 0 2px;"><strong>អង្គប្រជុំសម្រេចបាន៖</strong> ${dotted(d.decisions)}</p>
      <p style="margin: 10px 0 0; text-indent: 24px;">${dotted(d.closingLine)}</p>
      ${dualSignatures({
        leftTitle: d.leftSigTitle || 'ប្រធានអង្គប្រជុំ',
        datePlace: d.datePlace,
        rightTitle: d.rightSigTitle || 'លេខាធិការអង្គប្រជុំ',
      })}
      ${photosHtml(true)}
    `;
  } else if (id === 'mission_report') {
    const d = templateState.missionReport;
    bodyHtml = `
      ${nationHeader}
      <p style="text-align: center; font-family: ${headingFont}; font-size: 12pt; margin: 14px 0 4px;">របាយការណ៍បេសកកម្ម ឬ ទស្សនកិច្ច</p>
      <p style="text-align: center; font-family: ${bodyFont}; font-size: 11pt; margin: 0 0 14px;">ស្តីពី ${dotted(d.topic)}</p>
      <p style="margin: 6px 0; text-indent: 24px; line-height: 1.75;">
        អនុវត្តតាមលិខិតបេសកកម្មរបស់ ${dotted(d.missionRefOrg)} ចុះថ្ងៃទី ${dotted(d.missionRefDate, '.... ខែ .... ឆ្នាំ ....')}
        ក្រុមប្រតិភូ ដឹកនាំដោយលោក ${dotted(d.delegationLeader)}
        បានបំពេញបេសកកម្មនៅ ${dotted(d.location)} អស់រយៈ ${dotted(d.duration, '........')}
        ចាប់ពីថ្ងៃទី ${dotted(d.startDate, '.... ខែ .... ឆ្នាំ ....')} សម្រេចបានលទ្ធផលជាផ្លែផ្កាដូចតទៅ ÷
      </p>
      ${d.outcomes.trim() ? linesToHtml(d.outcomes) : '<p style="margin: 8px 0;">........................................................................................</p>'}
      <p style="margin: 12px 0 0; text-indent: 24px;">
        អាស្រ័យហេតុនេះសូមលោក ${dotted(d.closingRecipient)} មេត្តាជ្រាបជារបាយការណ៍ ។
      </p>
      ${dualSignatures({
        leftTitle: d.leftSigTitle || 'ប្រធានក្រុមប្រតិភូ',
        datePlace: d.datePlace,
        rightTitle: d.rightSigTitle || 'អ្នករាយការណ៍',
      })}
      ${photosHtml(true)}
    `;
  } else if (id === 'invitation_letter') {
    const d = templateState.invitationLetter;
    const recipients = getEffectiveInvitationRecipients(d);
    const outputMode = d.outputMode || 'letters';
    const envelopeSize = d.envelopeSize || 'a4_fold';
    const salutation = (d.envelopeSalutation || 'គោរពជូន').trim();
    const senderText = (d.envelopeSenderText || d.institutionHeader || '').trim();
    const includeLetters = outputMode === 'letters' || outputMode === 'both';
    const includeEnvelopes = outputMode === 'envelopes' || outputMode === 'both';

    const letterPages = includeLetters
      ? recipients.map((rcp, idx) => {
          const displayName = formatRecipientDisplayName(rcp.prefix, rcp.fullName);
          const orgSuffix = rcp.organization.trim()
            ? ` (${escapeHtmlText(rcp.organization.trim())})`
            : '';
          const pageBreak = idx > 0 ? 'page-break-before: always;' : '';
          return `
            <div style="${pageBreak}">
              <table style="width: 100%; border-collapse: collapse; margin-bottom: 8px;">
                <tr>
                  <td style="width: 38%; vertical-align: top; font-family: ${headingFont}; font-size: 10.5pt;">
                    ${d.institutionHeader.trim() ? escapeHtmlText(d.institutionHeader).replace(/\n/g, '<br/>') : 'ឈ្មោះអង្គភាព ......'}
                  </td>
                  <td style="width: 62%; vertical-align: top;">${nationHeader}</td>
                </tr>
              </table>
              <p style="text-align: center; font-family: ${headingFont}; font-size: 12pt; margin: 16px 0;">លិខិតអញ្ជើញ</p>
              <p style="margin: 6px 0; text-indent: 24px; line-height: 1.75;">
                ${dotted(d.inviterTitle, 'នាយកសាលា .................')} មានកិត្តិយសសូមអញ្ជើញ ${displayName ? `<strong>${escapeHtmlText(displayName)}</strong>` : 'លោក ....................................'}
                ឋានៈ ${dotted(rcp.role)}${orgSuffix} ចូលរួមប្រជុំពិភាក្សាការងារ៖ ${dotted(d.purpose)}
              </p>
              <p style="margin: 10px 0 4px; font-weight: bold;">របៀបវារៈ៖</p>
              ${linesToHtml(d.agenda)}
              <p style="margin: 10px 0 4px;"><strong>កាលបរិច្ឆេទ៖</strong> នៅ ${dotted(d.dateTime)}</p>
              <p style="margin: 4px 0;"><strong>ទីកន្លែង៖</strong> នៅ ${dotted(d.venueAddress)}</p>
              ${rightOnlySignature(d.datePlace, d.signatureFooter || 'ហត្ថលេខា ឈ្មោះ និង ត្រា')}
            </div>
          `;
        })
      : [];

    const renderSingleEnvelopeHtml = (
      rcp: (typeof recipients)[number],
      widthCss: string,
      heightCss: string
    ) => {
      const displayName = formatRecipientDisplayName(rcp.prefix, rcp.fullName);
      return `
        <table style="width: ${widthCss}; height: ${heightCss}; border: 1.5px solid #334155; border-collapse: collapse; margin: 0 auto; font-family: ${bodyFont}; background: #ffffff;">
          <tr>
            <td style="width: 62%; padding: 14px 16px 6px 18px; vertical-align: top; font-family: ${headingFont}; font-size: 9.5pt; line-height: 1.5;">
              ${senderText ? escapeHtmlText(senderText).replace(/\n/g, '<br/>') : 'ឈ្មោះអង្គភាព / អ្នកផ្ញើ'}
            </td>
            <td style="width: 38%; padding: 12px 14px 6px 8px; vertical-align: top; text-align: right;">
              <div style="display: inline-block; width: 68px; height: 52px; border: 1px dashed #64748b; text-align: center; vertical-align: middle; font-size: 8pt; color: #64748b; padding-top: 16px;">
                ${isEn ? 'STAMP' : 'តែម'}
              </div>
            </td>
          </tr>
          <tr>
            <td colspan="2" style="padding: 12px 24px 18px 28%; vertical-align: middle; text-align: left; line-height: 1.75;">
              <p style="margin: 0 0 4px; font-family: ${headingFont}; font-size: 11.5pt;">${escapeHtmlText(salutation)}</p>
              <p style="margin: 0; font-size: 13pt; font-weight: bold;">${displayName ? escapeHtmlText(displayName) : '........................................'}</p>
              ${rcp.role.trim() ? `<p style="margin: 2px 0 0; font-size: 11pt;">${escapeHtmlText(rcp.role.trim())}</p>` : ''}
              ${rcp.organization.trim() ? `<p style="margin: 2px 0 0; font-size: 10.5pt; color: #334155;">${escapeHtmlText(rcp.organization.trim())}</p>` : ''}
              ${rcp.addressOrPhone.trim() ? `<p style="margin: 2px 0 0; font-size: 10pt; color: #475569;">${escapeHtmlText(rcp.addressOrPhone.trim())}</p>` : ''}
            </td>
          </tr>
        </table>
      `;
    };

    const envelopePages: string[] = [];
    if (includeEnvelopes) {
      if (envelopeSize === 'a4_fold') {
        for (let i = 0; i < recipients.length; i += 2) {
          const topEnv = renderSingleEnvelopeHtml(recipients[i], '100%', '112mm');
          const bottomEnv = recipients[i + 1]
            ? `<div style="border-top: 1px dashed #94a3b8; margin: 14mm 0; text-align: center; font-size: 8.5pt; color: #64748b;">✂ - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - ✂</div>${renderSingleEnvelopeHtml(recipients[i + 1], '100%', '112mm')}`
            : '';
          const needsBreak = includeLetters || i > 0 ? 'page-break-before: always;' : '';
          envelopePages.push(`<div style="${needsBreak} padding-top: 4mm;">${topEnv}${bottomEnv}</div>`);
        }
      } else {
        const w = envelopeSize === 'c5' ? '100%' : '100%';
        const h = envelopeSize === 'c5' ? '145mm' : '96mm';
        const pageClass = envelopeSize === 'c5' ? 'EnvC5' : 'EnvDL';
        recipients.forEach((rcp, idx) => {
          const needsBreak = includeLetters || idx > 0 ? 'page-break-before: always;' : '';
          envelopePages.push(
            `<div class="${pageClass}" style="${needsBreak} padding: 8px 0;">${renderSingleEnvelopeHtml(rcp, w, h)}</div>`
          );
        });
      }
    }

    bodyHtml = [...letterPages, ...envelopePages].join('');
  } else if (id === 'individual_report') {
    const d = templateState.individualReport;
    const renderRows = (
      title: string,
      rows: Array<{ date: string; activity: string; result: string }>
    ) => {
      const first = rows[0] || { date: '', activity: '', result: '' };
      const rest = rows.slice(1);
      return `
        <tr>
          <td style="border: 1px solid #334155; padding: 6px; text-align: center;">${escapeHtmlText(first.date)}</td>
          <td style="border: 1px solid #334155; padding: 6px; font-weight: bold;">${escapeHtmlText(title)}${first.activity ? `<br/><span style="font-weight: normal;">${escapeHtmlText(first.activity)}</span>` : ''}</td>
          <td style="border: 1px solid #334155; padding: 6px;">${escapeHtmlText(first.result)}</td>
        </tr>
        ${rest
          .map(
            (r) => `
          <tr>
            <td style="border: 1px solid #334155; padding: 6px; text-align: center;">${escapeHtmlText(r.date)}</td>
            <td style="border: 1px solid #334155; padding: 6px;">${escapeHtmlText(r.activity)}</td>
            <td style="border: 1px solid #334155; padding: 6px;">${escapeHtmlText(r.result)}</td>
          </tr>
        `
          )
          .join('')}
      `;
    };
    bodyHtml = `
      ${nationHeader}
      <p style="text-align: center; font-family: ${headingFont}; font-size: 12pt; margin: 14px 0 4px;">របាយការណ៍ការងារសង្ខេបរបស់មន្ត្រី ឬ បុគ្គលិក</p>
      <p style="text-align: center; font-family: ${bodyFont}; font-size: 11pt; margin: 0 0 12px;">ប្រចាំខែ ${dotted(d.periodMonth, '............')} ឆ្នាំ ${dotted(d.periodYear, '........')}</p>
      <p style="margin: 8px 0 10px;">
        ខ្ញុំបាទ-នាងខ្ញុំឈ្មោះ <strong>${dotted(d.staffName)}</strong> &nbsp;&nbsp;&nbsp;
        មុខងារ <strong>${dotted(d.staffRole)}</strong>
      </p>
      <table style="width: 100%; border-collapse: collapse; font-family: ${bodyFont}; font-size: 10pt;">
        <thead>
          <tr style="background: #f1f5f9;">
            <th style="border: 1px solid #334155; padding: 7px; width: 22%;">ថ្ងៃ ខែ ឆ្នាំ</th>
            <th style="border: 1px solid #334155; padding: 7px; width: 46%;">សកម្មភាពការងារ</th>
            <th style="border: 1px solid #334155; padding: 7px; width: 32%;">លទ្ធផល</th>
          </tr>
        </thead>
        <tbody>
          ${renderRows('១. សកម្មភាពអនុវត្ត', d.rows.implemented)}
          ${renderRows('២. សកម្មភាពបន្ត', d.rows.nextActions)}
          ${renderRows('៣. សំណូមពរ', d.rows.suggestions)}
        </tbody>
      </table>
      ${rightOnlySignature(d.datePlace, d.signatureFooter || 'ហត្ថលេខា និង ឈ្មោះ')}
      ${photosHtml(true)}
    `;
  } else if (id === 'periodic_summary') {
    const d = templateState.periodicSummary;
    const nums = computePeriodicSectionNumbers(d);
    const sections: string[] = [];
    if (nums.specializedActivities) {
      sections.push(
        `<p style="margin: 10px 0 3px; font-weight: bold;">${nums.specializedActivities}. ការងារសកម្មភាពសម្រាប់ជំនាញ</p>${linesToHtml(d.specializedActivities)}`
      );
    }
    if (nums.generalActivities) {
      sections.push(
        `<p style="margin: 10px 0 3px; font-weight: bold;">${nums.generalActivities}. ការងារសកម្មភាពរួម</p>${linesToHtml(d.generalActivities)}`
      );
    }
    if (nums.actionPlan) {
      sections.push(
        `<p style="margin: 10px 0 3px; font-weight: bold;">${nums.actionPlan}. ទិសដៅសកម្មភាព</p>${linesToHtml(d.actionPlan)}`
      );
    }
    if (nums.suggestions) {
      sections.push(
        `<p style="margin: 10px 0 3px; font-weight: bold;">${nums.suggestions}. សំណូមពរ</p>${linesToHtml(d.suggestions)}`
      );
    }
    bodyHtml = `
      <table style="width: 100%; border-collapse: collapse; margin-bottom: 8px;">
        <tr>
          <td style="width: 38%; vertical-align: top; font-family: ${headingFont}; font-size: 10.5pt;">
            ${d.institutionHeader.trim() ? escapeHtmlText(d.institutionHeader).replace(/\n/g, '<br/>') : 'ឈ្មោះ អង្គភាព៖ ......'}
          </td>
          <td style="width: 62%; vertical-align: top;">${nationHeader}</td>
        </tr>
      </table>
      <p style="text-align: center; font-family: ${headingFont}; font-size: 12pt; margin: 14px 0 4px;">របាយការណ៍</p>
      <p style="text-align: center; font-family: ${headingFont}; font-size: 11pt; margin: 0 0 12px;">បូកសរុបការអនុវត្តការងារប្រចាំ (${dotted(d.periodLabel, 'ខែ')}) ឆ្នាំ (${dotted(d.yearLabel, '....')})</p>
      ${sections.join('') || '<p>........................................................................................</p>'}
      ${dualSignatures({
        leftTitle: d.leftSigTitle || 'ប្រធាន',
        leftFooter: 'ហត្ថលេខា ឈ្មោះ និង ត្រា',
        datePlace: d.datePlace,
        rightTitle: d.rightSigTitle || 'អ្នកធ្វើរបាយការណ៍',
      })}
      ${photosHtml(true)}
    `;
  } else {
    const tpl = customTemplates.find((t) => t.id === id);
    if (tpl) {
      const values: TemplateFieldValueMap = templateState.customDataByTemplateId[tpl.id] || {};
      const fieldBlocks = tpl.fields
        .map((field) => {
          const val = values[field.id];
          if (field.type === 'table') {
            const cols = field.tableColumns?.length
              ? field.tableColumns
              : ['ថ្ងៃ ខែ ឆ្នាំ', 'បរិយាយ', 'លទ្ធផល'];
            const rows = Array.isArray(val) ? (val as CustomTableRow[]) : [];
            return `
              <p style="margin: 10px 0 4px; font-weight: bold;">${escapeHtmlText(field.label)}</p>
              <table style="width: 100%; border-collapse: collapse; font-size: 10pt;">
                <thead>
                  <tr style="background: #f1f5f9;">
                    ${cols.map((c) => `<th style="border: 1px solid #334155; padding: 6px;">${escapeHtmlText(c)}</th>`).join('')}
                  </tr>
                </thead>
                <tbody>
                  ${
                    rows.length > 0
                      ? rows
                          .map(
                            (r) =>
                              `<tr>${cols.map((c) => `<td style="border: 1px solid #334155; padding: 6px;">${escapeHtmlText(r[c] || '')}</td>`).join('')}</tr>`
                          )
                          .join('')
                      : `<tr>${cols.map(() => `<td style="border: 1px solid #334155; padding: 10px;"></td>`).join('')}</tr>`
                  }
                </tbody>
              </table>
            `;
          }
          const strVal = typeof val === 'string' ? val : '';
          if (field.type === 'text' || field.type === 'date') {
            return `<p style="margin: 5px 0;"><strong>${escapeHtmlText(field.label)}៖</strong> ${dotted(strVal)}</p>`;
          }
          return `<p style="margin: 10px 0 3px; font-weight: bold;">${escapeHtmlText(field.label)}</p>${strVal.trim() ? linesToHtml(strVal) : '<p style="margin: 2px 0 2px 18px;">............................................................</p>'}`;
        })
        .join('');

      const compHtml = tpl.includeComposition
        ? `
          <p style="margin: 10px 0 4px; font-weight: bold;">${isEn ? 'Participant Composition' : 'សមាសភាពចូលរួម'}</p>
          <table style="width: 100%; border-collapse: collapse; font-size: 10pt;">
            ${roleSummaries
              .map(
                (r) =>
                  `<tr>
                    <td style="padding: 2px 8px 2px 18px;">− ${escapeHtmlText(getLocalizedRoleLabel(r.role, language, enRolesMap))}</td>
                    <td style="padding: 2px 8px;">${isEn ? `Total ${formatNum(r.total)}` : `សរុប ${formatNum(r.total)}នាក់`}</td>
                    <td style="padding: 2px 8px;">${isEn ? `Female ${formatNum(r.female)}` : `ស្រី ${formatNum(r.female)}នាក់`}</td>
                  </tr>`
              )
              .join('')}
            <tr>
              <td style="padding: 4px 8px; text-align: right; font-weight: bold;">${isEn ? 'Grand Total' : 'សរុបរួម'}</td>
              <td style="padding: 4px 8px; font-weight: bold;">${formatNum(stats.total)}</td>
              <td style="padding: 4px 8px; font-weight: bold;">${isEn ? `Female ${formatNum(stats.female)}` : `ស្រី ${formatNum(stats.female)}នាក់`}</td>
            </tr>
          </table>
        `
        : '';

      bodyHtml = `
        ${
          tpl.showInstitutionHeader
            ? `<table style="width: 100%; border-collapse: collapse; margin-bottom: 8px;">
                <tr>
                  <td style="width: 38%; vertical-align: top; font-family: ${headingFont}; font-size: 10.5pt;">
                    ${meta.institutionHeader ? escapeHtmlText(meta.institutionHeader).replace(/\n/g, '<br/>') : ''}
                  </td>
                  <td style="width: 62%; vertical-align: top;">${tpl.showNationHeader ? nationHeader : ''}</td>
                </tr>
              </table>`
            : tpl.showNationHeader
              ? nationHeader
              : ''
        }
        <p style="text-align: center; font-family: ${headingFont}; font-size: 12pt; margin: 14px 0 4px;">${escapeHtmlText(tpl.docTitle || tpl.name)}</p>
        ${tpl.subtitlePrefix ? `<p style="text-align: center; font-size: 11pt; margin: 0 0 12px;">${escapeHtmlText(tpl.subtitlePrefix)} ${escapeHtmlText(meta.reportTitle || meta.title || '')}</p>` : ''}
        ${fieldBlocks}
        ${compHtml}
        ${
          tpl.showLeftSignature
            ? dualSignatures({
                leftHeader: tpl.leftSigHeader,
                leftTitle: tpl.leftSigTitle,
                leftFooter: tpl.leftSigFooter,
                datePlace: meta.reportSolarDate || '',
                rightTitle: tpl.rightSigTitle,
                rightFooter: tpl.rightSigFooter,
              })
            : rightOnlySignature(meta.reportSolarDate || '', tpl.rightSigFooter)
        }
        ${photosHtml(tpl.includePhotos)}
      `;
    }
  }

  return `
    <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
      <head>
        <meta charset="utf-8" />
        <title>${escapeHtmlText(meta.reportTitle || meta.title || 'Report')}</title>
        <style>
          @page { size: A4; margin: 18mm 16mm; }
          @page env_dl { size: 220mm 110mm; margin: 6mm; }
          @page env_c5 { size: 229mm 162mm; margin: 8mm; }
          div.EnvDL { page: env_dl; }
          div.EnvC5 { page: env_c5; }
          body { font-family: ${bodyFont}; font-size: 10.5pt; color: #0f172a; line-height: 1.6; }
        </style>
      </head>
      <body>${bodyHtml}</body>
    </html>
  `;
}
