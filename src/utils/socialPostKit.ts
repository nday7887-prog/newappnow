import type {
  AppLanguage,
  AppendixPhoto,
  AttendanceEntry,
  RoleSortConfig,
  SessionMeta,
} from '../types/attendance';
import type {
  CustomTableRow,
  ReportTemplateSchema,
  SessionReportTemplatesState,
} from '../types/reportTemplates';
import {
  calculateAttendanceStats,
  calculateRoleSummaries,
  DEFAULT_ROLE_SORT_CONFIG,
  getFileDateSuffix,
  sanitizeExportFileName,
  toKhmerDigits,
} from './attendanceLogic';
import { wrapPosterText } from './qrPoster';
import { BUILT_IN_REPORT_TEMPLATE_OPTIONS } from './reportTemplates';

export type SocialCaptionStyle = 'official' | 'short' | 'invite';
export type SocialGraphicAspect = 'landscape' | 'square';

export interface SocialCaptionSet {
  official: string;
  short: string;
  invite: string;
}

function cleanText(val?: string | null): string {
  return (val || '').replace(/\r\n/g, '\n').trim();
}

function isPlaceholderBullet(line: string): boolean {
  const stripped = line.replace(/\s+/g, '');
  if (!stripped) return true;
  // Ignore bare numbered bullets like "១-", "២-", "1.", "3)" or dotted blanks like "......"
  if (/^[0-9០-៩]+[\-–—.)]+$/.test(stripped)) return true;
  if (/^[.…_\-–—]+$/.test(stripped)) return true;
  return false;
}

function firstNonEmptyLines(text?: string | null, maxLines = 3): string[] {
  return cleanText(text)
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => !isPlaceholderBullet(line))
    .slice(0, maxLines);
}

export function resolveSocialTemplateLabel(
  templateId: string,
  customTemplates: readonly ReportTemplateSchema[] = [],
  language: AppLanguage = 'km'
): string {
  const isEn = language === 'en';
  const builtIn = BUILT_IN_REPORT_TEMPLATE_OPTIONS.find((opt) => opt.id === templateId);
  if (builtIn) return isEn ? builtIn.nameEn : builtIn.nameKm;
  const custom = customTemplates.find((tpl) => tpl.id === templateId);
  if (custom) return custom.name || custom.docTitle || (isEn ? 'Custom Template' : 'ទម្រង់ផ្ទាល់ខ្លួន');
  return isEn ? 'Workshop / Meeting Report (I–IX)' : 'របាយការណ៍វគ្គ/កិច្ចប្រជុំ (I–IX)';
}

function buildAttendanceBlock(
  entries: readonly AttendanceEntry[],
  roleSortConfig: RoleSortConfig,
  isEn: boolean,
  fmt: (n: number) => string
): string[] {
  const stats = calculateAttendanceStats(entries);
  if (stats.total <= 0) return [];
  const roles = calculateRoleSummaries(entries, roleSortConfig).slice(0, 6);
  const lines: string[] = [
    isEn
      ? `👥 Total Attendance: ${fmt(stats.total)} participants (Female: ${fmt(stats.female)}, Male: ${fmt(stats.male)})`
      : `👥 សមាសភាពចូលរួមសរុប៖ ${fmt(stats.total)} នាក់ (ស្រី ${fmt(stats.female)} នាក់ · ប្រុស ${fmt(stats.male)} នាក់)`,
  ];
  roles.forEach((r) => {
    lines.push(
      isEn
        ? `  • ${r.role}: ${fmt(r.total)} (F: ${fmt(r.female)})`
        : `  − ${r.role}៖ ${fmt(r.total)} នាក់ (ស្រី ${fmt(r.female)} នាក់)`
    );
  });
  return lines;
}

function buildShortStatsLine(
  entries: readonly AttendanceEntry[],
  isEn: boolean,
  fmt: (n: number) => string
): string {
  const stats = calculateAttendanceStats(entries);
  if (stats.total <= 0) return '';
  return isEn
    ? `👥 Attended by ${fmt(stats.total)} participants (${fmt(stats.female)} female).`
    : `👥 មានអ្នកចូលរួមសរុប ${fmt(stats.total)} នាក់ (ស្រី ${fmt(stats.female)} នាក់)។`;
}

function resolveTemplateHeadline(params: {
  meta: SessionMeta;
  templateId: string;
  templateState?: SessionReportTemplatesState;
  customTemplates?: readonly ReportTemplateSchema[];
  isEn: boolean;
}): { title: string; kicker: string; dateText: string; location: string } {
  const { meta, templateId, templateState, customTemplates = [], isEn } = params;
  const fallbackTitle =
    cleanText(meta.reportTitle) ||
    cleanText(meta.title) ||
    (isEn ? 'Meeting / Workshop' : 'កិច្ចប្រជុំ / សិក្ខាសាលា');
  const defaultDate = cleanText(meta.date) || cleanText(meta.reportSolarDate);
  const defaultLocation = cleanText(meta.reportLocation);

  if (templateState && templateId === 'meeting_minutes') {
    const mm = templateState.meetingMinutes;
    const topic = cleanText(mm.topic) || cleanText(mm.meetingSubject) || fallbackTitle;
    return {
      title: isEn ? `Meeting Minutes: ${topic}` : `កំណត់ហេតុអង្គប្រជុំ៖ ${topic}`,
      kicker: isEn ? 'MEETING MINUTES' : 'កំណត់ហេតុអង្គប្រជុំ',
      dateText: cleanText(mm.openingDateTimeLocation) || defaultDate,
      location: defaultLocation,
    };
  }
  if (templateState && templateId === 'mission_report') {
    const mr = templateState.missionReport;
    const topic = cleanText(mr.topic) || fallbackTitle;
    return {
      title: isEn ? `Mission Report: ${topic}` : `របាយការណ៍បេសកកម្ម៖ ${topic}`,
      kicker: isEn ? 'MISSION / VISIT REPORT' : 'របាយការណ៍បេសកកម្ម',
      dateText: cleanText(mr.startDate) || defaultDate,
      location: cleanText(mr.location) || defaultLocation,
    };
  }
  if (templateState && templateId === 'invitation_letter') {
    const inv = templateState.invitationLetter;
    const purpose = cleanText(inv.purpose) || fallbackTitle;
    return {
      title: isEn ? `Invitation: ${purpose}` : `លិខិតអញ្ជើញ៖ ${purpose}`,
      kicker: isEn ? 'OFFICIAL INVITATION' : 'លិខិតអញ្ជើញ',
      dateText: cleanText(inv.dateTime) || defaultDate,
      location: cleanText(inv.venueAddress) || defaultLocation,
    };
  }
  if (templateState && templateId === 'individual_report') {
    const ind = templateState.individualReport;
    const period = [cleanText(ind.periodMonth), cleanText(ind.periodYear)].filter(Boolean).join(' ');
    const base = isEn ? 'Individual Staff Report' : 'របាយការណ៍ផ្ទាល់ខ្លួន';
    return {
      title: period ? `${base} ${period}` : `${base} — ${fallbackTitle}`,
      kicker: isEn ? 'INDIVIDUAL REPORT' : 'របាយការណ៍ផ្ទាល់ខ្លួន',
      dateText: cleanText(ind.datePlace) || defaultDate,
      location: defaultLocation,
    };
  }
  if (templateState && templateId === 'periodic_summary') {
    const ps = templateState.periodicSummary;
    const period = [cleanText(ps.periodLabel), cleanText(ps.yearLabel)].filter(Boolean).join(' ');
    const base = isEn ? 'Periodic Summary Report' : 'របាយការណ៍បូកសរុប';
    return {
      title: period ? `${base} ${period}` : `${base} — ${fallbackTitle}`,
      kicker: isEn ? 'PERIODIC SUMMARY' : 'របាយការណ៍បូកសរុប',
      dateText: cleanText(ps.datePlace) || defaultDate,
      location: defaultLocation,
    };
  }
  const customSchema = customTemplates.find((tpl) => tpl.id === templateId);
  if (customSchema) {
    const customTitle = cleanText(customSchema.docTitle) || cleanText(customSchema.name) || fallbackTitle;
    return {
      title: fallbackTitle && customTitle !== fallbackTitle ? `${customTitle}៖ ${fallbackTitle}` : customTitle,
      kicker: customSchema.name || (isEn ? 'CUSTOM REPORT' : 'របាយការណ៍'),
      dateText: defaultDate,
      location: defaultLocation,
    };
  }

  return {
    title: fallbackTitle,
    kicker: isEn ? 'OFFICIAL EVENT SUMMARY' : 'របាយការណ៍សកម្មភាពផ្លូវការ',
    dateText: defaultDate,
    location: defaultLocation,
  };
}

export function buildFacebookCaptions(params: {
  meta: SessionMeta;
  entries: readonly AttendanceEntry[];
  language: AppLanguage;
  shareUrl?: string;
  roleSortConfig?: RoleSortConfig;
  templateState?: SessionReportTemplatesState;
  customTemplates?: readonly ReportTemplateSchema[];
  templateIdOverride?: string;
}): SocialCaptionSet {
  const {
    meta,
    entries,
    language,
    shareUrl = '',
    roleSortConfig = DEFAULT_ROLE_SORT_CONFIG,
    templateState,
    customTemplates = [],
    templateIdOverride,
  } = params;
  const isEn = language === 'en';
  const fmt = (n: number) => (isEn ? String(n) : toKhmerDigits(n));
  const templateId = templateIdOverride || templateState?.activeTemplateId || 'standard_workshop';

  const institutionLines = firstNonEmptyLines(meta.institutionHeader, 2);
  const attendanceBlock = buildAttendanceBlock(entries, roleSortConfig, isEn, fmt);
  const shortStatsLine = buildShortStatsLine(entries, isEn, fmt);
  const defaultDate = cleanText(meta.date) || cleanText(meta.reportSolarDate);
  const defaultLocation = cleanText(meta.reportLocation);
  const fallbackTitle =
    cleanText(meta.reportTitle) ||
    cleanText(meta.title) ||
    (isEn ? 'Meeting / Workshop' : 'កិច្ចប្រជុំ / សិក្ខាសាលា');

  // Helper to append share link cleanly to invite caption
  const appendShareLink = (lines: string[]) => {
    if (!shareUrl) return;
    lines.push('');
    lines.push(isEn ? '👉 Check-in link:' : '👉 តំណភ្ជាប់ចុះវត្តមាន៖');
    lines.push(shareUrl);
  };

  // ---- TEMPLATE: MEETING MINUTES ----
  if (templateState && templateId === 'meeting_minutes') {
    const mm = templateState.meetingMinutes;
    const topic = cleanText(mm.topic) || cleanText(mm.meetingSubject) || fallbackTitle;
    const whenWhere = cleanText(mm.openingDateTimeLocation);
    const presided = cleanText(mm.presidedBy);
    const agendaLines = firstNonEmptyLines(mm.agenda, 3);
    const discussionLines = firstNonEmptyLines(mm.discussion, 2);
    const decisionLines = firstNonEmptyLines(mm.decisions, 3);

    const official: string[] = [];
    if (institutionLines.length > 0) official.push(`🏛 ${institutionLines.join(' - ')}`);
    official.push(isEn ? `📝 Meeting Minutes: ${topic}` : `📝 កំណត់ហេតុអង្គប្រជុំ៖ ${topic}`);
    if (whenWhere) {
      official.push(`🗓 ${whenWhere}`);
    } else {
      if (defaultDate) official.push(`📅 ${isEn ? 'Date:' : 'កាលបរិច្ឆេទ៖'} ${defaultDate}`);
      if (defaultLocation) official.push(`📍 ${isEn ? 'Venue:' : 'ទីកន្លែង៖'} ${defaultLocation}`);
    }
    if (presided) official.push(`👤 ${isEn ? 'Presided by:' : 'ដឹកនាំអង្គប្រជុំដោយ៖'} ${presided}`);
    if (attendanceBlock.length > 0) {
      official.push('');
      official.push(...attendanceBlock);
    }
    if (agendaLines.length > 0) {
      official.push('');
      official.push(isEn ? '📋 Agenda:' : '📋 របៀបវារៈ៖');
      official.push(...agendaLines);
    }
    if (discussionLines.length > 0) {
      official.push('');
      official.push(isEn ? '💬 Key Discussion:' : '💬 ខ្លឹមសារពិភាក្សាសំខាន់ៗ៖');
      official.push(...discussionLines);
    }
    if (decisionLines.length > 0) {
      official.push('');
      official.push(isEn ? '✅ Decisions:' : '✅ សេចក្តីសម្រេចរបស់អង្គប្រជុំ៖');
      official.push(...decisionLines);
    }
    official.push('');
    official.push(isEn ? '#MeetingMinutes #Decisions #Work' : '#កំណត់ហេតុ #អង្គប្រជុំ #សេចក្តីសម្រេច');

    const short: string[] = [
      isEn ? `📝 Minutes: ${topic}` : `📝 កំណត់ហេតុ៖ ${topic}`,
    ];
    if (whenWhere || defaultDate) short.push(`📅 ${whenWhere || defaultDate}`);
    if (shortStatsLine) short.push(shortStatsLine);
    if (decisionLines.length > 0) short.push(`✅ ${decisionLines[0]}`);
    else if (agendaLines.length > 0) short.push(`📋 ${agendaLines[0]}`);
    short.push('');
    short.push(isEn ? '#MeetingMinutes #Highlights' : '#កំណត់ហេតុ #អង្គប្រជុំ');

    const invite: string[] = [
      isEn ? '📢 Meeting Notice & Attendance' : '📢 សេចក្តីជូនដំណឹងកិច្ចប្រជុំ និងចុះវត្តមាន',
      `📌 ${topic}`,
    ];
    if (whenWhere) invite.push(`🗓 ${whenWhere}`);
    else {
      if (defaultDate) invite.push(`📅 ${isEn ? 'Date:' : 'កាលបរិច្ឆេទ៖'} ${defaultDate}`);
      if (defaultLocation) invite.push(`📍 ${isEn ? 'Venue:' : 'ទីកន្លែង៖'} ${defaultLocation}`);
    }
    if (agendaLines.length > 0) {
      invite.push('');
      invite.push(isEn ? '📋 Agenda:' : '📋 របៀបវារៈ៖');
      invite.push(...agendaLines);
    }
    appendShareLink(invite);
    invite.push('');
    invite.push(isEn ? '#Meeting #Attendance' : '#អង្គប្រជុំ #ចុះវត្តមាន');

    return { official: official.join('\n'), short: short.join('\n'), invite: invite.join('\n') };
  }

  // ---- TEMPLATE: MISSION REPORT ----
  if (templateState && templateId === 'mission_report') {
    const mr = templateState.missionReport;
    const topic = cleanText(mr.topic) || fallbackTitle;
    const refOrg = cleanText(mr.missionRefOrg);
    const refDate = cleanText(mr.missionRefDate);
    const leader = cleanText(mr.delegationLeader);
    const loc = cleanText(mr.location) || defaultLocation;
    const duration = cleanText(mr.duration);
    const startDate = cleanText(mr.startDate) || defaultDate;
    const outcomeLines = firstNonEmptyLines(mr.outcomes, 4);

    const official: string[] = [];
    if (institutionLines.length > 0) official.push(`🏛 ${institutionLines.join(' - ')}`);
    official.push(isEn ? `🧭 Mission Report: ${topic}` : `🧭 របាយការណ៍បេសកកម្ម៖ ${topic}`);
    if (refOrg || refDate) {
      const refText = [refOrg, refDate].filter(Boolean).join(' · ');
      official.push(`📄 ${isEn ? 'Ref:' : 'យោងលិខិតបេសកកម្ម៖'} ${refText}`);
    }
    if (leader) official.push(`👤 ${isEn ? 'Delegation Leader:' : 'ប្រធានក្រុមប្រតិភូ៖'} ${leader}`);
    if (startDate || duration) {
      const timeText = [startDate, duration].filter(Boolean).join(' · ');
      official.push(`📅 ${isEn ? 'Schedule / Duration:' : 'កាលបរិច្ឆេទ / រយៈពេល៖'} ${timeText}`);
    }
    if (loc) official.push(`📍 ${isEn ? 'Location:' : 'ទីកន្លែងបេសកកម្ម៖'} ${loc}`);
    if (attendanceBlock.length > 0) {
      official.push('');
      official.push(...attendanceBlock);
    }
    if (outcomeLines.length > 0) {
      official.push('');
      official.push(isEn ? '✅ Mission Outcomes:' : '✅ លទ្ធផលបេសកកម្មទទួលបាន៖');
      official.push(...outcomeLines);
    }
    official.push('');
    official.push(isEn ? '#MissionReport #FieldVisit #Cambodia' : '#របាយការណ៍បេសកកម្ម #ទស្សនកិច្ច #ការងារ');

    const short: string[] = [isEn ? `🧭 Mission: ${topic}` : `🧭 បេសកកម្ម៖ ${topic}`];
    const metaPair = [loc ? `📍 ${loc}` : '', duration ? `⏱ ${duration}` : startDate ? `📅 ${startDate}` : ''].filter(Boolean);
    if (metaPair.length > 0) short.push(metaPair.join(' | '));
    if (leader) short.push(`👤 ${leader}`);
    if (outcomeLines.length > 0) short.push(`✅ ${outcomeLines[0]}`);
    short.push('');
    short.push(isEn ? '#FieldWork #Mission' : '#បេសកកម្ម #សកម្មភាពការងារ');

    const invite: string[] = [
      isEn ? '📢 Mission / Field Visit Coordination' : '📢 ជូនដំណឹងបេសកកម្ម / ទស្សនកិច្ច និងចុះវត្តមាន',
      `🧭 ${topic}`,
    ];
    if (startDate) invite.push(`📅 ${isEn ? 'Date:' : 'កាលបរិច្ឆេទ៖'} ${startDate}`);
    if (loc) invite.push(`📍 ${isEn ? 'Location:' : 'ទីកន្លែង៖'} ${loc}`);
    if (leader) invite.push(`👤 ${isEn ? 'Leader:' : 'ប្រធានក្រុម៖'} ${leader}`);
    appendShareLink(invite);
    invite.push('');
    invite.push(isEn ? '#Mission #CheckIn' : '#បេសកកម្ម #ចុះវត្តមាន');

    return { official: official.join('\n'), short: short.join('\n'), invite: invite.join('\n') };
  }

  // ---- TEMPLATE: INVITATION LETTER ----
  if (templateState && templateId === 'invitation_letter') {
    const inv = templateState.invitationLetter;
    const orgLines = firstNonEmptyLines(inv.institutionHeader || meta.institutionHeader, 2);
    const inviter = cleanText(inv.inviterTitle);
    const purpose = cleanText(inv.purpose) || fallbackTitle;
    const agendaLines = firstNonEmptyLines(inv.agenda, 4);
    const dateTime = cleanText(inv.dateTime) || defaultDate;
    const venue = cleanText(inv.venueAddress) || defaultLocation;

    const official: string[] = [];
    if (orgLines.length > 0) official.push(`🏛 ${orgLines.join(' - ')}`);
    official.push(isEn ? `✉️ Official Invitation: ${purpose}` : `✉️ លិខិតអញ្ជើញ៖ ${purpose}`);
    if (inviter) official.push(`📣 ${isEn ? 'Invited by:' : 'អញ្ជើញដោយ៖'} ${inviter}`);
    if (dateTime) official.push(`📅 ${isEn ? 'Date & Time:' : 'កាលបរិច្ឆេទ និងម៉ោង៖'} ${dateTime}`);
    if (venue) official.push(`📍 ${isEn ? 'Venue:' : 'ទីកន្លែង៖'} ${venue}`);
    if (agendaLines.length > 0) {
      official.push('');
      official.push(isEn ? '📋 Agenda:' : '📋 របៀបវារៈ៖');
      official.push(...agendaLines);
    }
    if (shareUrl) {
      official.push('');
      official.push(isEn ? '👉 Confirm / Check-in link:' : '👉 តំណភ្ជាប់ចុះវត្តមាន៖');
      official.push(shareUrl);
    }
    official.push('');
    official.push(isEn ? '#OfficialInvitation #Event #Meeting' : '#លិខិតអញ្ជើញ #អញ្ជើញចូលរួម #កិច្ចប្រជុំ');

    const short: string[] = [isEn ? `✉️ You are invited: ${purpose}` : `✉️ សូមគោរពអញ្ជើញ៖ ${purpose}`];
    const pair = [dateTime ? `📅 ${dateTime}` : '', venue ? `📍 ${venue}` : ''].filter(Boolean);
    if (pair.length > 0) short.push(pair.join(' | '));
    if (shareUrl) short.push(`👉 ${shareUrl}`);
    short.push('');
    short.push(isEn ? '#Invitation #Meeting' : '#លិខិតអញ្ជើញ #វត្តមានឌីជីថល');

    const invite: string[] = [
      isEn ? '📢 Respectful Invitation to Attend' : '📢 សូមគោរពអញ្ជើញចូលរួមកម្មវិធី',
      `📌 ${purpose}`,
    ];
    if (dateTime) invite.push(`📅 ${isEn ? 'Date & Time:' : 'កាលបរិច្ឆេទ៖'} ${dateTime}`);
    if (venue) invite.push(`📍 ${isEn ? 'Venue:' : 'ទីកន្លែង៖'} ${venue}`);
    if (agendaLines.length > 0) {
      invite.push('');
      invite.push(isEn ? '📋 Agenda:' : '📋 របៀបវារៈ៖');
      invite.push(...agendaLines);
    }
    appendShareLink(invite);
    invite.push('');
    invite.push(isEn ? '#Registration #Invitation' : '#លិខិតអញ្ជើញ #ចុះវត្តមាន');

    return { official: official.join('\n'), short: short.join('\n'), invite: invite.join('\n') };
  }

  // ---- TEMPLATE: INDIVIDUAL REPORT ----
  if (templateState && templateId === 'individual_report') {
    const ind = templateState.individualReport;
    const period = [cleanText(ind.periodMonth), cleanText(ind.periodYear)].filter(Boolean).join(' ');
    const staffName = cleanText(ind.staffName) || cleanText(meta.organizerName);
    const staffRole = cleanText(ind.staffRole) || cleanText(meta.organizerRole);
    const implemented = ind.rows.implemented
      .map((r) => [cleanText(r.activity), cleanText(r.result)].filter(Boolean).join(' — '))
      .filter(Boolean);
    const nextActions = ind.rows.nextActions
      .map((r) => cleanText(r.activity))
      .filter(Boolean);
    const suggestions = ind.rows.suggestions
      .map((r) => cleanText(r.activity))
      .filter(Boolean);

    const official: string[] = [];
    if (institutionLines.length > 0) official.push(`🏛 ${institutionLines.join(' - ')}`);
    official.push(
      isEn
        ? `🗂 Individual Report${period ? `: ${period}` : ''}`
        : `🗂 របាយការណ៍ផ្ទាល់ខ្លួន${period ? ` ${period}` : ''}`
    );
    if (staffName || staffRole) {
      official.push(`👤 ${[staffName, staffRole].filter(Boolean).join(' — ')}`);
    }
    if (implemented.length > 0) {
      official.push('');
      official.push(isEn ? '✅ Completed Activities:' : '✅ សកម្មភាពបានអនុវត្ត៖');
      implemented.slice(0, 4).forEach((line) => official.push(`  • ${line}`));
    }
    if (nextActions.length > 0) {
      official.push('');
      official.push(isEn ? '⏭ Next Actions:' : '⏭ សកម្មភាពបន្ត៖');
      nextActions.slice(0, 3).forEach((line) => official.push(`  • ${line}`));
    }
    if (suggestions.length > 0) {
      official.push('');
      official.push(isEn ? '💡 Suggestions:' : '💡 សំណូមពរ៖');
      suggestions.slice(0, 2).forEach((line) => official.push(`  • ${line}`));
    }
    official.push('');
    official.push(isEn ? '#IndividualReport #Progress #Work' : '#របាយការណ៍ផ្ទាល់ខ្លួន #សកម្មភាពការងារ #លទ្ធផល');

    const short: string[] = [
      isEn
        ? `🗂 Work Update${period ? ` (${period})` : ''}`
        : `🗂 សង្ខេបការងារ${period ? ` (${period})` : ''}`,
    ];
    if (staffName) short.push(`👤 ${staffName}`);
    if (implemented.length > 0) short.push(`✅ ${implemented[0]}`);
    if (nextActions.length > 0) short.push(`⏭ ${nextActions[0]}`);
    short.push('');
    short.push(isEn ? '#Progress #TeamWork' : '#សកម្មភាពការងារ #លទ្ធផល');

    const invite: string[] = [
      isEn ? '📢 Team Check-In & Progress Update' : '📢 កិច្ចប្រជុំតាមដានវឌ្ឍនភាពការងារ និងចុះវត្តមាន',
      `📌 ${period ? `${isEn ? 'Report' : 'របាយការណ៍'} ${period}` : fallbackTitle}`,
    ];
    if (defaultDate) invite.push(`📅 ${defaultDate}`);
    if (defaultLocation) invite.push(`📍 ${defaultLocation}`);
    appendShareLink(invite);
    invite.push('');
    invite.push(isEn ? '#CheckIn #WorkUpdate' : '#ចុះវត្តមាន #ការងារ');

    return { official: official.join('\n'), short: short.join('\n'), invite: invite.join('\n') };
  }

  // ---- TEMPLATE: PERIODIC SUMMARY ----
  if (templateState && templateId === 'periodic_summary') {
    const ps = templateState.periodicSummary;
    const orgLines = firstNonEmptyLines(ps.institutionHeader || meta.institutionHeader, 2);
    const period = [cleanText(ps.periodLabel), cleanText(ps.yearLabel)].filter(Boolean).join(' ');
    const specialized = firstNonEmptyLines(ps.specializedActivities, 3);
    const general = firstNonEmptyLines(ps.generalActivities, 3);
    const actionPlan = firstNonEmptyLines(ps.actionPlan, 3);
    const suggestions = firstNonEmptyLines(ps.suggestions, 2);

    const official: string[] = [];
    if (orgLines.length > 0) official.push(`🏛 ${orgLines.join(' - ')}`);
    official.push(
      isEn
        ? `📊 Periodic Summary Report${period ? `: ${period}` : ''}`
        : `📊 របាយការណ៍បូកសរុបការងារ${period ? ` ${period}` : ''}`
    );
    if (defaultDate) official.push(`📅 ${isEn ? 'Date:' : 'កាលបរិច្ឆេទ៖'} ${defaultDate}`);
    if (attendanceBlock.length > 0) {
      official.push('');
      official.push(...attendanceBlock);
    }
    if (specialized.length > 0) {
      official.push('');
      official.push(isEn ? 'I. Specialized Activities:' : 'I. ការងារជំនាញ៖');
      official.push(...specialized);
    }
    if (general.length > 0) {
      official.push('');
      official.push(isEn ? 'II. General Activities:' : 'II. ការងាររួម៖');
      official.push(...general);
    }
    if (actionPlan.length > 0) {
      official.push('');
      official.push(isEn ? 'III. Action Plan:' : 'III. ទិសដៅអនុវត្តបន្ត៖');
      official.push(...actionPlan);
    }
    if (suggestions.length > 0) {
      official.push('');
      official.push(isEn ? 'IV. Suggestions:' : 'IV. សំណូមពរ៖');
      official.push(...suggestions);
    }
    official.push('');
    official.push(isEn ? '#SummaryReport #Results #ActionPlan' : '#របាយការណ៍បូកសរុប #លទ្ធផលការងារ #ទិសដៅ');

    const short: string[] = [
      isEn
        ? `📊 Summary${period ? `: ${period}` : ` — ${fallbackTitle}`}`
        : `📊 បូកសរុបការងារ${period ? ` ${period}` : `៖ ${fallbackTitle}`}`,
    ];
    if (shortStatsLine) short.push(shortStatsLine);
    if (specialized.length > 0) short.push(`✅ ${specialized[0]}`);
    else if (general.length > 0) short.push(`✅ ${general[0]}`);
    if (actionPlan.length > 0) short.push(`🎯 ${actionPlan[0]}`);
    short.push('');
    short.push(isEn ? '#Summary #Highlights' : '#បូកសរុប #សកម្មភាពការងារ');

    const invite: string[] = [
      isEn ? '📢 Summary Review Meeting & Check-In' : '📢 កិច្ចប្រជុំបូកសរុបការងារ និងចុះវត្តមាន',
      `📊 ${period || fallbackTitle}`,
    ];
    if (defaultDate) invite.push(`📅 ${defaultDate}`);
    if (defaultLocation) invite.push(`📍 ${defaultLocation}`);
    appendShareLink(invite);
    invite.push('');
    invite.push(isEn ? '#SummaryMeeting #Attendance' : '#ប្រជុំបូកសរុប #ចុះវត្តមាន');

    return { official: official.join('\n'), short: short.join('\n'), invite: invite.join('\n') };
  }

  // ---- TEMPLATE: CUSTOM REPORT TEMPLATE ----
  const customSchema = customTemplates.find((tpl) => tpl.id === templateId);
  if (customSchema) {
    const fieldValues = templateState?.customDataByTemplateId?.[customSchema.id] || {};
    const customTitle = cleanText(customSchema.docTitle) || cleanText(customSchema.name) || fallbackTitle;
    const sections: Array<{ label: string; lines: string[] }> = [];
    for (const field of customSchema.fields) {
      const val = fieldValues[field.id];
      if (typeof val === 'string') {
        const lines = firstNonEmptyLines(val, 2);
        if (lines.length > 0) {
          sections.push({ label: field.label, lines });
        }
      } else if (Array.isArray(val) && val.length > 0) {
        const rows = val as CustomTableRow[];
        const rowLines = rows
          .map((row) =>
            Object.values(row)
              .map((v) => cleanText(v))
              .filter(Boolean)
              .join(' — ')
          )
          .filter(Boolean)
          .slice(0, 3);
        if (rowLines.length > 0) {
          sections.push({ label: field.label, lines: rowLines.map((r) => `• ${r}`) });
        }
      }
      if (sections.length >= 4) break;
    }

    const official: string[] = [];
    if (institutionLines.length > 0) official.push(`🏛 ${institutionLines.join(' - ')}`);
    official.push(`📌 ${customTitle}`);
    if (fallbackTitle && fallbackTitle !== customTitle) official.push(`📝 ${fallbackTitle}`);
    if (defaultDate) official.push(`📅 ${isEn ? 'Date:' : 'កាលបរិច្ឆេទ៖'} ${defaultDate}`);
    if (defaultLocation) official.push(`📍 ${isEn ? 'Venue:' : 'ទីកន្លែង៖'} ${defaultLocation}`);
    if (attendanceBlock.length > 0 && (customSchema.includeComposition || entries.length > 0)) {
      official.push('');
      official.push(...attendanceBlock);
    }
    for (const section of sections) {
      official.push('');
      official.push(`▸ ${section.label}`);
      official.push(...section.lines);
    }
    official.push('');
    official.push(isEn ? '#Report #Activity #Cambodia' : '#របាយការណ៍ #សកម្មភាពការងារ #វត្តមានឌីជីថល');

    const short: string[] = [`✨ ${customTitle}`];
    const pair = [defaultDate ? `📅 ${defaultDate}` : '', defaultLocation ? `📍 ${defaultLocation}` : ''].filter(Boolean);
    if (pair.length > 0) short.push(pair.join(' | '));
    if (shortStatsLine) short.push(shortStatsLine);
    if (sections.length > 0) short.push(sections[0].lines[0]);
    short.push('');
    short.push(isEn ? '#Highlights #Report' : '#សកម្មភាពការងារ #របាយការណ៍');

    const invite: string[] = [
      isEn ? '📢 Invitation & Attendance Registration' : '📢 សូមគោរពអញ្ជើញចូលរួម និងចុះវត្តមាន',
      `📌 ${customTitle}`,
    ];
    if (defaultDate) invite.push(`📅 ${defaultDate}`);
    if (defaultLocation) invite.push(`📍 ${defaultLocation}`);
    appendShareLink(invite);
    invite.push('');
    invite.push(isEn ? '#Registration #Attendance' : '#ចុះវត្តមាន #កិច្ចប្រជុំ');

    return { official: official.join('\n'), short: short.join('\n'), invite: invite.join('\n') };
  }

  // ---- DEFAULT / STANDARD WORKSHOP REPORT (I–IX) ----
  const title = fallbackTitle;
  const location = defaultLocation;
  const dateText = defaultDate;
  const summaryLines = firstNonEmptyLines(meta.reportObjectives || meta.reportIntro || meta.meetingReport, 2);
  const outcomeLines = firstNonEmptyLines(meta.reportConclusion || meta.reportStrengths, 2);

  // 1) Official Facebook Report Post
  const officialLines: string[] = [];
  if (institutionLines.length > 0) {
    officialLines.push(`🏛 ${institutionLines.join(' - ')}`);
  }
  officialLines.push(`📌 ${title}`);
  if (dateText) officialLines.push(`📅 ${isEn ? 'Date:' : 'កាលបរិច្ឆេទ៖'} ${dateText}`);
  if (location) officialLines.push(`📍 ${isEn ? 'Venue:' : 'ទីកន្លែង៖'} ${location}`);

  if (attendanceBlock.length > 0) {
    officialLines.push('');
    officialLines.push(...attendanceBlock);
  }

  if (summaryLines.length > 0) {
    officialLines.push('');
    officialLines.push(isEn ? '🎯 Summary:' : '🎯 គោលបំណង / សេចក្តីសង្ខេប៖');
    summaryLines.forEach((line) => officialLines.push(line));
  }

  if (outcomeLines.length > 0) {
    officialLines.push('');
    officialLines.push(isEn ? '✅ Key Outcomes:' : '✅ លទ្ធផល និងសេចក្តីសន្និដ្ឋាន៖');
    outcomeLines.forEach((line) => officialLines.push(line));
  }

  officialLines.push('');
  officialLines.push(
    isEn
      ? '#Report #Meeting #Cambodia #Attendance'
      : '#របាយការណ៍ #កិច្ចប្រជុំ #ការងារ #វត្តមានឌីជីថល'
  );

  // 2) Short & Engaging Facebook Caption
  const shortLines: string[] = [`✨ ${title}`];
  const metaPair: string[] = [];
  if (dateText) metaPair.push(`📅 ${dateText}`);
  if (location) metaPair.push(`📍 ${location}`);
  if (metaPair.length > 0) shortLines.push(metaPair.join(' | '));
  if (shortStatsLine) {
    shortLines.push(shortStatsLine);
  }
  if (outcomeLines.length > 0) {
    shortLines.push(`✅ ${outcomeLines[0]}`);
  } else if (summaryLines.length > 0) {
    shortLines.push(summaryLines[0]);
  }
  shortLines.push('');
  shortLines.push(isEn ? '#Highlights #TeamWork' : '#សកម្មភាពការងារ #វត្តមានឌីជីថល');

  // 3) Invitation / Check-in Link Post
  const inviteLines: string[] = [
    isEn ? '📢 Invitation & Attendance Registration' : '📢 សូមគោរពអញ្ជើញចូលរួម និងចុះវត្តមាន',
    `📌 ${title}`,
  ];
  if (dateText) inviteLines.push(`📅 ${isEn ? 'Date:' : 'កាលបរិច្ឆេទ៖'} ${dateText}`);
  if (location) inviteLines.push(`📍 ${isEn ? 'Venue:' : 'ទីកន្លែង៖'} ${location}`);
  appendShareLink(inviteLines);
  inviteLines.push('');
  inviteLines.push(isEn ? '#Registration #Attendance' : '#ចុះវត្តមាន #កិច្ចប្រជុំ');

  return {
    official: officialLines.join('\n'),
    short: shortLines.join('\n'),
    invite: inviteLines.join('\n'),
  };
}

export function buildSocialImageFileName(
  topic: string,
  kind: 'cover_landscape' | 'cover_square' | 'photo',
  index?: number
): string {
  const safeTopic = sanitizeExportFileName(topic || 'Report', 'Social').slice(0, 48).trim();
  const dateSuffix = getFileDateSuffix();
  if (kind === 'photo') {
    const idxText = String((index ?? 0) + 1).padStart(2, '0');
    return `FB_Photo_${idxText}_${safeTopic}_${dateSuffix}.jpg`;
  }
  const tag = kind === 'cover_square' ? '1080x1080' : '1200x630';
  return `FB_Cover_${tag}_${safeTopic}_${dateSuffix}.png`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  targetW: number,
  targetH: number
) {
  const imgRatio = img.width / img.height;
  const targetRatio = targetW / targetH;
  let drawW = targetW;
  let drawH = targetH;
  let offsetX = 0;
  let offsetY = 0;
  if (imgRatio > targetRatio) {
    drawW = targetH * imgRatio;
    offsetX = (targetW - drawW) / 2;
  } else {
    drawH = targetW / imgRatio;
    offsetY = (targetH - drawH) / 2;
  }
  ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
}

export async function renderSocialGraphicCanvas(
  canvas: HTMLCanvasElement,
  options: {
    meta: SessionMeta;
    entries: readonly AttendanceEntry[];
    coverPhoto?: AppendixPhoto | null;
    aspect: SocialGraphicAspect;
    language: AppLanguage;
    templateState?: SessionReportTemplatesState;
    customTemplates?: readonly ReportTemplateSchema[];
    templateIdOverride?: string;
  }
): Promise<void> {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const isSquare = options.aspect === 'square';
  const width = isSquare ? 1080 : 1200;
  const height = isSquare ? 1080 : 630;
  canvas.width = width;
  canvas.height = height;

  const isEn = options.language === 'en';
  const fmt = (n: number) => (isEn ? String(n) : toKhmerDigits(n));
  const primaryFont = "'Kantumruy Pro', 'Battambang', system-ui, sans-serif";

  const stats = calculateAttendanceStats(options.entries);
  const templateId = options.templateIdOverride || options.templateState?.activeTemplateId || 'standard_workshop';
  const headline = resolveTemplateHeadline({
    meta: options.meta,
    templateId,
    templateState: options.templateState,
    customTemplates: options.customTemplates,
    isEn,
  });
  const title = headline.title;
  const orgLine = firstNonEmptyLines(options.meta.institutionHeader, 1)[0] || '';
  const dateText = headline.dateText;
  const locationText = headline.location;

  // Background: cover photo or royal indigo ceremonial gradient
  const img = options.coverPhoto?.dataUrl ? await loadImage(options.coverPhoto.dataUrl) : null;
  if (img) {
    drawCoverImage(ctx, img, width, height);
    const overlay = ctx.createLinearGradient(0, 0, 0, height);
    overlay.addColorStop(0, 'rgba(15, 23, 42, 0.45)');
    overlay.addColorStop(0.45, 'rgba(30, 27, 75, 0.62)');
    overlay.addColorStop(1, 'rgba(15, 23, 42, 0.94)');
    ctx.fillStyle = overlay;
    ctx.fillRect(0, 0, width, height);
  } else {
    const bgGrad = ctx.createLinearGradient(0, 0, width, height);
    bgGrad.addColorStop(0, '#1e1b4b');
    bgGrad.addColorStop(0.55, '#312e81');
    bgGrad.addColorStop(1, '#0f172a');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.fillStyle = 'rgba(245, 158, 11, 0.14)';
    ctx.beginPath();
    ctx.arc(width - 100, 90, isSquare ? 260 : 200, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(99, 102, 241, 0.18)';
    ctx.beginPath();
    ctx.arc(90, height - 60, isSquare ? 240 : 180, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Ceremonial top accent strip
  const accentGrad = ctx.createLinearGradient(0, 0, width, 0);
  accentGrad.addColorStop(0, '#f59e0b');
  accentGrad.addColorStop(0.5, '#fbbf24');
  accentGrad.addColorStop(1, '#6366f1');
  ctx.fillStyle = accentGrad;
  ctx.fillRect(0, 0, width, 12);

  const padX = isSquare ? 72 : 68;
  const maxContentW = width - padX * 2;

  // Top Org Kicker
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  if (orgLine) {
    ctx.font = `600 ${isSquare ? 26 : 22}px ${primaryFont}`;
    const orgLines = wrapPosterText(orgLine, maxContentW, (c) => ctx.measureText(c).width, 1);
    ctx.fillStyle = '#fde68a';
    ctx.fillText(orgLines[0] || orgLine, padX, isSquare ? 68 : 48);
  } else {
    ctx.font = `600 ${isSquare ? 24 : 20}px ${primaryFont}`;
    ctx.fillStyle = '#c7d2fe';
    ctx.fillText(headline.kicker, padX, isSquare ? 68 : 48);
  }

  // Title positioned neatly in lower-middle area
  const titleFontSize = isSquare ? 52 : 42;
  const titleLineH = isSquare ? 74 : 60;
  ctx.font = `700 ${titleFontSize}px ${primaryFont}`;
  const titleLines = wrapPosterText(title, maxContentW, (c) => ctx.measureText(c).width, isSquare ? 4 : 3);
  const titleBlockH = Math.max(1, titleLines.length) * titleLineH;

  const bottomCardH = isSquare ? 132 : 96;
  const bottomY = height - (isSquare ? 72 : 48) - bottomCardH;
  const metaLineH = isSquare ? 42 : 34;
  const metaCount = (dateText ? 1 : 0) + (locationText ? 1 : 0);
  const metaBlockH = metaCount * metaLineH;

  const titleStartY = Math.max(
    isSquare ? 260 : 140,
    bottomY - 34 - metaBlockH - (metaCount > 0 ? 18 : 0) - titleBlockH
  );

  // Subtle gold bar above title
  ctx.fillStyle = '#f59e0b';
  drawRoundedRect(ctx, padX, titleStartY - 26, 86, 8, 4);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = `700 ${titleFontSize}px ${primaryFont}`;
  titleLines.forEach((line, idx) => {
    ctx.fillText(line, padX, titleStartY + idx * titleLineH);
  });

  // Date & Location metadata lines
  let metaCursorY = titleStartY + titleBlockH + 18;
  ctx.font = `500 ${isSquare ? 28 : 23}px ${primaryFont}`;
  ctx.fillStyle = '#e2e8f0';
  if (dateText) {
    ctx.fillText(`📅 ${dateText}`, padX, metaCursorY);
    metaCursorY += metaLineH;
  }
  if (locationText) {
    const locLines = wrapPosterText(`📍 ${locationText}`, maxContentW, (c) => ctx.measureText(c).width, 1);
    ctx.fillText(locLines[0] || `📍 ${locationText}`, padX, metaCursorY);
  }

  // Bottom frosted stats bar
  ctx.save();
  drawRoundedRect(ctx, padX, bottomY, maxContentW, bottomCardH, 20);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  const midY = bottomY + bottomCardH / 2;
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${isSquare ? 30 : 25}px ${primaryFont}`;
  ctx.fillStyle = '#ffffff';
  if (stats.total > 0) {
    const summaryText = isEn
      ? `Total: ${fmt(stats.total)}  ·  Female: ${fmt(stats.female)}  ·  Male: ${fmt(stats.male)}`
      : `អ្នកចូលរួមសរុប ${fmt(stats.total)} នាក់  ·  ស្រី ${fmt(stats.female)}  ·  ប្រុស ${fmt(stats.male)}`;
    ctx.fillText(summaryText, padX + 30, midY);
  } else {
    ctx.fillText(
      isEn ? 'Digital Attendance & Official Report' : 'ប្រព័ន្ធចុះវត្តមាន និងរបាយការណ៍ផ្លូវការ',
      padX + 30,
      midY
    );
  }
}
