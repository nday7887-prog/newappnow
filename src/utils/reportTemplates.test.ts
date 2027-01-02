import assert from 'node:assert/strict';
import test from 'node:test';
import type { AttendanceEntry, SessionMeta } from '../types/attendance';
import {
  BUILT_IN_REPORT_TEMPLATE_OPTIONS,
  buildTemplateWordExportHtml,
  computePeriodicSectionNumbers,
  createDefaultSessionReportTemplatesState,
  createEmptyCustomTemplateSchema,
  formatAttendeesFromEntries,
  hasNonStandardTemplateContent,
} from './reportTemplates';

const baseMeta: SessionMeta = {
  id: 'sess_test',
  ownerId: 'owner_1',
  title: 'កិច្ចប្រជុំប្រចាំខែ',
  reportTitle: 'កិច្ចប្រជុំប្រចាំខែ',
  date: 'ថ្ងៃទី២៨ ខែធ្នូ ឆ្នាំ២០២៦',
  institutionHeader: 'សាលាបឋមសិក្សា',
  reportLocation: 'សាលប្រជុំធំ',
  reportReference: '',
  reportIntro: '',
  reportObjectives: '',
  reportProcess: '',
  reportStrengths: '',
  reportImprovements: '',
  reportChallenges: '',
  reportSolutions: '',
  reportSuggestions: '',
  reportNextSteps: '',
  reportConclusion: '',
  meetingReport: '',
  reportLunarDate: '',
  reportSolarDate: 'ថ្ងៃទី២៨ ខែធ្នូ ឆ្នាំ២០២៦',
  reportApprovalTitle: 'នាយកសាលា',
  reportApprovalName: 'សុខ ដារ៉ា',
  reportApprovalSignature: '',
  reportReporterLabel: 'អ្នកធ្វើរបាយការណ៍',
  reportEnglishJson: '',
  organizerName: 'ចាន់ សុភា',
  organizerRole: 'លេខាធិការ',
  organizerSignature: '',
  isPublicCheckIn: true,
  allowParticipantViewList: true,
  createdAtMs: 1,
  updatedAtMs: 1,
};

const sampleEntries: AttendanceEntry[] = [
  {
    id: 'e1',
    sessionId: 'sess_test',
    sessionOwnerId: 'owner_1',
    submittedBy: 'public_qr',
    fullName: 'សុខ សំណាង',
    gender: 'ប្រុស',
    role: 'នាយកសាលា',
    phone: '012345678',
    signature: '',
    createdAtMs: 1,
    updatedAtMs: 1,
  },
  {
    id: 'e2',
    sessionId: 'sess_test',
    sessionOwnerId: 'owner_1',
    submittedBy: 'public_qr',
    fullName: 'ចាន់ ធីតា',
    gender: 'ស្រី',
    role: 'គ្រូបង្រៀន',
    phone: '098765432',
    signature: '',
    createdAtMs: 2,
    updatedAtMs: 2,
  },
];

test('BUILT_IN_REPORT_TEMPLATE_OPTIONS includes standard plus all 5 attached Khmer formats', () => {
  const ids = BUILT_IN_REPORT_TEMPLATE_OPTIONS.map((o) => o.id);
  assert.deepEqual(ids, [
    'standard_workshop',
    'meeting_minutes',
    'mission_report',
    'invitation_letter',
    'individual_report',
    'periodic_summary',
  ]);
});

test('formatAttendeesFromEntries formats Khmer and English attendee lines', () => {
  const km = formatAttendeesFromEntries(sampleEntries, 'km');
  assert.match(km, /១- សុខ សំណាង ជា នាយកសាលា/);
  assert.match(km, /២- ចាន់ ធីតា ជា គ្រូបង្រៀន/);

  const en = formatAttendeesFromEntries(sampleEntries, 'en');
  assert.match(en, /1\. សុខ សំណាង \(នាយកសាលា\)/);
  assert.match(en, /2\. ចាន់ ធីតា \(គ្រូបង្រៀន\)/);
});

test('computePeriodicSectionNumbers skips empty sections and re-numbers sequentially', () => {
  const state = createDefaultSessionReportTemplatesState(baseMeta);
  const nums = computePeriodicSectionNumbers({
    ...state.periodicSummary,
    specializedActivities: '១- ការងារជំនាញ A',
    generalActivities: '១- \n២- ',
    actionPlan: '',
    suggestions: '១- សំណូមពរ X',
  });
  assert.equal(nums.specializedActivities, 'I');
  assert.equal(nums.generalActivities, null);
  assert.equal(nums.actionPlan, null);
  assert.equal(nums.suggestions, 'II');
});

test('buildTemplateWordExportHtml renders all 5 official formats and escapes HTML safely', () => {
  const state = createDefaultSessionReportTemplatesState(baseMeta);

  // meeting_minutes
  const minutesHtml = buildTemplateWordExportHtml({
    meta: baseMeta,
    entries: sampleEntries,
    photos: [],
    templateState: {
      ...state,
      activeTemplateId: 'meeting_minutes',
      meetingMinutes: {
        ...state.meetingMinutes,
        topic: 'ប្រជុំ <script>alert(1)</script>',
        attendees: '១- សុខ សំណាង',
      },
    },
    customTemplates: [],
  });
  assert.match(minutesHtml, /កំណត់ហេតុអង្គប្រជុំ/);
  assert.doesNotMatch(minutesHtml, /<script>/);
  assert.match(minutesHtml, /&lt;script&gt;/);

  // mission_report
  const missionHtml = buildTemplateWordExportHtml({
    meta: baseMeta,
    entries: sampleEntries,
    photos: [],
    templateState: {
      ...state,
      activeTemplateId: 'mission_report',
      missionReport: { ...state.missionReport, topic: 'ទស្សនកិច្ចសិក្សា' },
    },
    customTemplates: [],
  });
  assert.match(missionHtml, /របាយការណ៍បេសកកម្ម ឬ ទស្សនកិច្ច/);

  // invitation_letter
  const inviteHtml = buildTemplateWordExportHtml({
    meta: baseMeta,
    entries: sampleEntries,
    photos: [],
    templateState: {
      ...state,
      activeTemplateId: 'invitation_letter',
      invitationLetter: { ...state.invitationLetter, inviteeName: 'លោក សុខ ដារ៉ា' },
    },
    customTemplates: [],
  });
  assert.match(inviteHtml, /លិខិតអញ្ជើញ/);

  // individual_report
  const indHtml = buildTemplateWordExportHtml({
    meta: baseMeta,
    entries: sampleEntries,
    photos: [],
    templateState: {
      ...state,
      activeTemplateId: 'individual_report',
      individualReport: { ...state.individualReport, staffName: 'ចាន់ សុភា' },
    },
    customTemplates: [],
  });
  assert.match(indHtml, /របាយការណ៍ការងារសង្ខេបរបស់មន្ត្រី ឬ បុគ្គលិក/);
  assert.match(indHtml, /១\. សកម្មភាពអនុវត្ត/);

  // periodic_summary
  const sumHtml = buildTemplateWordExportHtml({
    meta: baseMeta,
    entries: sampleEntries,
    photos: [],
    templateState: {
      ...state,
      activeTemplateId: 'periodic_summary',
      periodicSummary: {
        ...state.periodicSummary,
        specializedActivities: '១- រៀបចំផែនការ',
      },
    },
    customTemplates: [],
  });
  assert.match(sumHtml, /បូកសរុបការអនុវត្តការងារប្រចាំ/);
});

test('custom report template renders dynamic table rows and detects content', () => {
  const customTpl = createEmptyCustomTemplateSchema('របាយការណ៍គំរូថ្មី');
  customTpl.fields.push({
    id: 'tbl_1',
    label: 'តារាងសកម្មភាព',
    type: 'table',
    tableColumns: ['ថ្ងៃទី', 'សកម្មភាព'],
  });
  const baseState = createDefaultSessionReportTemplatesState(baseMeta);
  const filledState = {
    ...baseState,
    activeTemplateId: customTpl.id,
    customDataByTemplateId: {
      [customTpl.id]: {
        [customTpl.fields[0].id]: 'ខ្លឹមសារសាកល្បង',
        tbl_1: [{ ថ្ងៃទី: '២៨/១២', សកម្មភាព: 'ប្រជុំក្រុម' }],
      },
    },
  };
  assert.equal(hasNonStandardTemplateContent(filledState, [customTpl]), true);
  const html = buildTemplateWordExportHtml({
    meta: baseMeta,
    entries: sampleEntries,
    photos: [],
    templateState: filledState,
    customTemplates: [customTpl],
  });
  assert.match(html, /របាយការណ៍គំរូថ្មី/);
  assert.match(html, /ប្រជុំក្រុម/);
});

test('invitation_letter mail merge generates individual letters and envelopes safely', () => {
  const state = createDefaultSessionReportTemplatesState(baseMeta);
  const recipients = [
    {
      id: 'r1',
      prefix: 'លោក',
      fullName: 'សុខ សំណាង',
      role: 'នាយកសាលា',
      organization: 'សាលាបឋមសិក្សា A',
      addressOrPhone: '012 345 678',
      selected: true,
    },
    {
      id: 'r2',
      prefix: 'លោកស្រី',
      fullName: 'ចាន់ ធីតា',
      role: 'គ្រូបង្រៀន',
      organization: 'វិទ្យាល័យ <script>alert(1)</script>',
      addressOrPhone: 'ភ្នំពេញ',
      selected: true,
    },
    {
      id: 'r3',
      prefix: 'លោក',
      fullName: 'មិនត្រូវបង្ហាញ',
      role: 'ភ្ញៀវ',
      organization: '',
      addressOrPhone: '',
      selected: false,
    },
  ];

  const bothHtml = buildTemplateWordExportHtml({
    meta: baseMeta,
    entries: sampleEntries,
    photos: [],
    templateState: {
      ...state,
      activeTemplateId: 'invitation_letter',
      invitationLetter: {
        ...state.invitationLetter,
        recipients,
        outputMode: 'both',
        envelopeSize: 'a4_fold',
        envelopeSalutation: 'គោរពជូន',
      },
    },
    customTemplates: [],
  });
  assert.match(bothHtml, /លោក សុខ សំណាង/);
  assert.match(bothHtml, /លោកស្រី ចាន់ ធីតា/);
  assert.doesNotMatch(bothHtml, /មិនត្រូវបង្ហាញ/);
  assert.match(bothHtml, /គោរពជូន/);
  assert.match(bothHtml, /page-break-before: always/);
  assert.doesNotMatch(bothHtml, /<script>/);
  assert.match(bothHtml, /&lt;script&gt;/);

  const dlHtml = buildTemplateWordExportHtml({
    meta: baseMeta,
    entries: sampleEntries,
    photos: [],
    templateState: {
      ...state,
      activeTemplateId: 'invitation_letter',
      invitationLetter: {
        ...state.invitationLetter,
        recipients: recipients.slice(0, 1),
        outputMode: 'envelopes',
        envelopeSize: 'dl',
      },
    },
    customTemplates: [],
  });
  assert.match(dlHtml, /class="EnvDL"/);
  assert.match(dlHtml, /220mm 110mm/);
});

