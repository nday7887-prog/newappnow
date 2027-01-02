import test from 'node:test';
import assert from 'node:assert/strict';
import type { AttendanceEntry, SessionMeta } from '../types/attendance';
import {
  formatReportRefNumber,
  getDefaultReportNumberingConfig,
  hasConcreteReportReference,
  issueNextReportNumber,
} from './reportNumbering';
import { buildFacebookCaptions, buildSocialImageFileName, resolveSocialTemplateLabel } from './socialPostKit';
import { createDefaultSessionReportTemplatesState, formatCompositionSummaryText } from './reportTemplates';
import type { ReportTemplateSchema } from '../types/reportTemplates';
import {
  buildDuplicatedEntries,
  buildDuplicatedPhotos,
  buildDuplicatedSessionMeta,
  buildWordExportHtml,
} from './attendanceLogic';
import {
  addSavedSignatureToStore,
  emptySavedSignaturesStore,
  findSignatureDuplicate,
  loadSavedSignaturesCache,
  removeSavedSignatureFromStore,
  updateSavedSignatureInStore,
} from './savedSignatures';

function makeMeta(overrides?: Partial<SessionMeta>): SessionMeta {
  return {
    id: 'room_test_1',
    ownerId: 'owner_1',
    title: 'សិក្ខាសាលាបណ្តុះបណ្តាល',
    reportTitle: 'សិក្ខាសាលាបណ្តុះបណ្តាលគ្រូបង្គោល',
    date: 'ថ្ងៃទី២ ខែមករា ឆ្នាំ២០២៧',
    organizerName: 'សុខ ចាន់',
    organizerRole: 'មន្ត្រីបច្ចេកទេស',
    organizerSignature: '',
    meetingReport: '',
    institutionHeader: 'ក្រសួងអប់រំ យុវជន និងកីឡា\nនាយកដ្ឋានបឋមសិក្សា',
    reportLocation: 'សាលប្រជុំធំ',
    reportReference: '',
    reportIntro: '',
    reportObjectives: 'ពង្រឹងសមត្ថភាពគ្រូបង្រៀន',
    reportProcess: '',
    reportStrengths: 'មានការចូលរួមសកម្ម',
    reportImprovements: '',
    reportChallenges: '',
    reportSolutions: '',
    reportSuggestions: '',
    reportNextSteps: '',
    reportConclusion: 'សិក្ខាសាលាបានបញ្ចប់ដោយជោគជ័យ',
    reportLunarDate: '',
    reportSolarDate: '',
    reportApprovalTitle: 'ប្រធាននាយកដ្ឋាន',
    reportApprovalName: 'លី វិសាល',
    reportApprovalSignature: '',
    reportReporterLabel: 'អ្នកធ្វើរបាយការណ៍',
    isPublicCheckIn: true,
    createdAtMs: 1,
    updatedAtMs: 1,
    ...overrides,
  };
}

const sampleEntries: AttendanceEntry[] = [
  {
    id: 'e1',
    sessionId: 'room_test_1',
    sessionOwnerId: 'owner_1',
    submittedBy: 'guest',
    fullName: 'សុខ សំណាង',
    gender: 'ប្រុស',
    role: 'នាយកសាលា',
    phone: '012345678',
    signature: 'data:image/png;base64,abc',
    createdAtMs: 1,
    updatedAtMs: 1,
  },
  {
    id: 'e2',
    sessionId: 'room_test_1',
    sessionOwnerId: 'owner_1',
    submittedBy: 'guest',
    fullName: 'ចាន់ ស្រីពៅ',
    gender: 'ស្រី',
    role: 'គ្រូបង្រៀន',
    phone: '012345679',
    signature: 'data:image/png;base64,def',
    createdAtMs: 2,
    updatedAtMs: 2,
  },
  {
    id: 'e3',
    sessionId: 'room_test_1',
    sessionOwnerId: 'owner_1',
    submittedBy: 'guest',
    fullName: 'កែវ ដារ៉ា',
    gender: 'ប្រុស',
    role: 'គ្រូបង្រៀន',
    phone: '012345680',
    signature: 'data:image/png;base64,ghi',
    createdAtMs: 3,
    updatedAtMs: 3,
  },
];

test('formatReportRefNumber and hasConcreteReportReference handle Khmer/Arabic digits and placeholders', () => {
  const cfg = getDefaultReportNumberingConfig();
  assert.equal(formatReportRefNumber(cfg, 1, 2027), 'លេខ ០០១/២៧ របក');
  assert.equal(
    formatReportRefNumber({ ...cfg, useKhmerDigits: false, prefix: 'No. ', suffix: '' }, 12, 2027),
    'No. 012/27'
  );
  assert.equal(hasConcreteReportReference(''), false);
  assert.equal(hasConcreteReportReference('លិខិតឧទ្ទេសនាមលេខ ....................................។'), false);
  assert.equal(hasConcreteReportReference('Reference Letter No. ........'), false);
  assert.equal(hasConcreteReportReference('លេខ ០០១/២៧ របក'), true);

  const issued = issueNextReportNumber('unit_test', { ...cfg, nextNumber: 5 }, 2027);
  assert.equal(issued.referenceText, 'លេខ ០០៥/២៧ របក');
  assert.equal(issued.nextConfig.nextNumber, 6);
});

test('formatCompositionSummaryText summarizes totals, gender, and roles in Khmer and English', () => {
  const km = formatCompositionSummaryText(sampleEntries, undefined, 'km');
  assert.ok(km.includes('សរុបរួមចំនួន ៣ នាក់'));
  assert.ok(km.includes('ស្រី ១ នាក់'));
  assert.ok(km.includes('គ្រូបង្រៀន'));
  assert.ok(km.includes('នាយកសាលា'));

  const en = formatCompositionSummaryText(sampleEntries, undefined, 'en');
  assert.ok(en.includes('Total: 3 participants (Female: 1, Male: 2)'));
});

test('buildFacebookCaptions generates official, short, and invite captions with metadata', () => {
  const km = buildFacebookCaptions({
    meta: makeMeta(),
    entries: sampleEntries,
    language: 'km',
    shareUrl: 'https://example.com/?s=room_test_1&p=1',
  });
  assert.ok(km.official.includes('សិក្ខាសាលាបណ្តុះបណ្តាលគ្រូបង្គោល'));
  assert.ok(km.official.includes('៣ នាក់'));
  assert.ok(km.short.includes('សាលប្រជុំធំ'));
  assert.ok(km.invite.includes('https://example.com/?s=room_test_1&p=1'));

  const fname = buildSocialImageFileName('សិក្ខាសាលា 2027', 'cover_landscape');
  assert.ok(fname.startsWith('FB_Cover_1200x630_'));
  assert.ok(fname.endsWith('.png'));
});

test('buildFacebookCaptions adapts content per report template and strips placeholder bullets', () => {
  const meta = makeMeta();
  const baseState = createDefaultSessionReportTemplatesState(meta);

  // 1. Meeting minutes — placeholder bullets like "១- \n២- \n៣- " must be stripped
  const minutesState = {
    ...baseState,
    activeTemplateId: 'meeting_minutes',
    meetingMinutes: {
      ...baseState.meetingMinutes,
      topic: 'ប្រជុំបូកសរុបប្រចាំខែមករា',
      presidedBy: 'ឯកឧត្តម លី វិសាល',
      agenda: '១- \n២- \n៣- ',
      discussion: 'ពិភាក្សាផែនការបង្រៀន',
      decisions: 'អនុម័តផែនការត្រីមាសទី១',
    },
  };
  const mmCaptions = buildFacebookCaptions({
    meta,
    entries: sampleEntries,
    language: 'km',
    shareUrl: 'https://example.com/?s=room_mm',
    templateState: minutesState,
  });
  assert.ok(mmCaptions.official.includes('កំណត់ហេតុអង្គប្រជុំ៖ ប្រជុំបូកសរុបប្រចាំខែមករា'));
  assert.ok(mmCaptions.official.includes('ឯកឧត្តម លី វិសាល'));
  assert.ok(mmCaptions.official.includes('អនុម័តផែនការត្រីមាសទី១'));
  assert.ok(!mmCaptions.official.includes('របៀបវារៈ'));
  assert.ok(mmCaptions.official.includes('#កំណត់ហេតុ'));

  // 2. Mission report
  const missionState = {
    ...baseState,
    activeTemplateId: 'mission_report',
    missionReport: {
      ...baseState.missionReport,
      topic: 'ចុះត្រួតពិនិត្យសាលាគោលដៅ',
      delegationLeader: 'លោក សុខ ចាន់',
      location: 'ខេត្តសៀមរាប',
      duration: '៣ ថ្ងៃ',
      outcomes: 'បានចុះជួបគ្រូបង្រៀន ២០ នាក់',
    },
  };
  const mrCaptions = buildFacebookCaptions({
    meta,
    entries: sampleEntries,
    language: 'km',
    templateState: missionState,
  });
  assert.ok(mrCaptions.official.includes('របាយការណ៍បេសកកម្ម៖ ចុះត្រួតពិនិត្យសាលាគោលដៅ'));
  assert.ok(mrCaptions.official.includes('ខេត្តសៀមរាប'));
  assert.ok(mrCaptions.official.includes('បានចុះជួបគ្រូបង្រៀន ២០ នាក់'));
  assert.ok(mrCaptions.official.includes('#របាយការណ៍បេសកកម្ម'));

  // 3. Invitation letter
  const inviteState = {
    ...baseState,
    activeTemplateId: 'invitation_letter',
    invitationLetter: {
      ...baseState.invitationLetter,
      purpose: 'សិក្ខាសាលាផ្សព្វផ្សាយគោលនយោបាយ',
      inviterTitle: 'នាយកដ្ឋានបឋមសិក្សា',
      dateTime: 'ថ្ងៃទី១០ ខែមករា ឆ្នាំ២០២៧ ម៉ោង ៨:០០ ព្រឹក',
      venueAddress: 'សាលប្រជុំក្រសួង',
    },
  };
  const invCaptions = buildFacebookCaptions({
    meta,
    entries: sampleEntries,
    language: 'km',
    shareUrl: 'https://example.com/?s=inv',
    templateState: inviteState,
  });
  assert.ok(invCaptions.official.includes('លិខិតអញ្ជើញ៖ សិក្ខាសាលាផ្សព្វផ្សាយគោលនយោបាយ'));
  assert.ok(invCaptions.official.includes('នាយកដ្ឋានបឋមសិក្សា'));
  assert.ok(invCaptions.official.includes('https://example.com/?s=inv'));
  assert.ok(invCaptions.official.includes('#លិខិតអញ្ជើញ'));

  // 4. Individual report
  const indState = {
    ...baseState,
    activeTemplateId: 'individual_report',
    individualReport: {
      ...baseState.individualReport,
      periodMonth: 'មករា',
      periodYear: '២០២៧',
      staffName: 'កញ្ញា ចាន់ ស្រីពៅ',
      staffRole: 'មន្ត្រីជំនាញ',
      rows: {
        implemented: [{ id: 'r1', date: '០២/០១/២០២៧', activity: 'រៀបចំឯកសារបណ្តុះបណ្តាល', result: 'សម្រេច ១០០%' }],
        nextActions: [{ id: 'r2', date: '០៥/០១/២០២៧', activity: 'បន្តចុះតាមដាន', result: '' }],
        suggestions: [],
      },
    },
  };
  const indCaptions = buildFacebookCaptions({
    meta,
    entries: sampleEntries,
    language: 'km',
    templateState: indState,
  });
  assert.ok(indCaptions.official.includes('របាយការណ៍ផ្ទាល់ខ្លួន មករា ២០២៧'));
  assert.ok(indCaptions.official.includes('កញ្ញា ចាន់ ស្រីពៅ'));
  assert.ok(indCaptions.official.includes('រៀបចំឯកសារបណ្តុះបណ្តាល — សម្រេច ១០០%'));

  // 5. Periodic summary — default blank specialized bullets ("១- \n២- \n៣- ") stripped
  const psState = {
    ...baseState,
    activeTemplateId: 'periodic_summary',
    periodicSummary: {
      ...baseState.periodicSummary,
      periodLabel: 'ត្រីមាសទី១',
      yearLabel: '២០២៧',
      specializedActivities: '១- \n២- \n៣- ',
      generalActivities: 'បើកវគ្គបណ្តុះបណ្តាលចំនួន ៣ វគ្គ',
      actionPlan: 'ពង្រីកទៅ ៥ ស្រុកបន្ថែម',
    },
  };
  const psCaptions = buildFacebookCaptions({
    meta,
    entries: sampleEntries,
    language: 'km',
    templateState: psState,
  });
  assert.ok(psCaptions.official.includes('របាយការណ៍បូកសរុបការងារ ត្រីមាសទី១ ២០២៧'));
  assert.ok(!psCaptions.official.includes('I. ការងារជំនាញ'));
  assert.ok(psCaptions.official.includes('បើកវគ្គបណ្តុះបណ្តាលចំនួន ៣ វគ្គ'));
  assert.ok(psCaptions.official.includes('ពង្រីកទៅ ៥ ស្រុកបន្ថែម'));

  // 6. Custom report template + override selector
  const customSchema: ReportTemplateSchema = {
    id: 'custom_tpl_1',
    name: 'របាយការណ៍ត្រួតពិនិត្យ',
    description: 'ទម្រង់ត្រួតពិនិត្យសាលារៀន',
    isBuiltIn: false,
    docTitle: 'របាយការណ៍ត្រួតពិនិត្យសាលារៀន',
    subtitlePrefix: '',
    showNationHeader: true,
    showInstitutionHeader: true,
    includeComposition: true,
    includePhotos: false,
    showLeftSignature: true,
    leftSigHeader: '',
    leftSigTitle: '',
    leftSigFooter: '',
    rightSigTitle: '',
    rightSigFooter: '',
    fields: [
      { id: 'f_finding', label: 'លទ្ធផលសង្កេត', type: 'textarea' },
      { id: 'f_table', label: 'តារាងសាលា', type: 'table', tableColumns: ['សាលា', 'ពិន្ទុ'] },
    ],
    updatedAtMs: 1,
  };
  const customState = {
    ...baseState,
    customDataByTemplateId: {
      custom_tpl_1: {
        f_finding: 'ថ្នាក់រៀនមានសណ្តាប់ធ្នាប់ល្អ',
        f_table: [{ សាលា: 'សាលាបឋមសិក្សា ក', ពិន្ទុ: '៩៥' }],
      },
    },
  };
  const customCaptions = buildFacebookCaptions({
    meta,
    entries: sampleEntries,
    language: 'km',
    templateState: customState,
    customTemplates: [customSchema],
    templateIdOverride: 'custom_tpl_1',
  });
  assert.ok(customCaptions.official.includes('របាយការណ៍ត្រួតពិនិត្យសាលារៀន'));
  assert.ok(customCaptions.official.includes('លទ្ធផលសង្កេត'));
  assert.ok(customCaptions.official.includes('ថ្នាក់រៀនមានសណ្តាប់ធ្នាប់ល្អ'));
  assert.ok(customCaptions.official.includes('សាលាបឋមសិក្សា ក — ៩៥'));
  assert.equal(resolveSocialTemplateLabel('custom_tpl_1', [customSchema], 'km'), 'របាយការណ៍ត្រួតពិនិត្យ');
});

test('multi-person savedSignatures store separates approver/reporter lists and supports edit/delete', () => {
  const empty = loadSavedSignaturesCache('u1');
  assert.deepEqual(empty.approver, []);
  assert.deepEqual(empty.reporter, []);

  let store = emptySavedSignaturesStore();
  store = addSavedSignatureToStore(store, {
    id: 'sig_app_1',
    ownerId: 'u1',
    slot: 'approver',
    name: 'លី វិសាល',
    role: 'ប្រធានអង្គភាព',
    signature: 'data:image/png;base64,app1',
    createdAtMs: 100,
    updatedAtMs: 100,
  });
  store = addSavedSignatureToStore(store, {
    id: 'sig_app_2',
    ownerId: 'u1',
    slot: 'approver',
    name: 'សុខ សំណាង',
    role: 'អនុប្រធានអង្គភាព',
    signature: 'data:image/png;base64,app2',
    createdAtMs: 200,
    updatedAtMs: 200,
  });
  store = addSavedSignatureToStore(store, {
    id: 'sig_rep_1',
    ownerId: 'u1',
    slot: 'reporter',
    name: 'ចាន់ តារា',
    role: 'អ្នកធ្វើរបាយការណ៍',
    signature: 'data:image/png;base64,rep1',
    createdAtMs: 150,
    updatedAtMs: 150,
  });

  assert.equal(store.approver.length, 2);
  assert.equal(store.reporter.length, 1);
  assert.equal(store.approver[0].name, 'សុខ សំណាង');

  const dup = findSignatureDuplicate(store.approver, {
    name: 'លី វិសាល',
    role: 'ប្រធានអង្គភាព',
    signature: 'data:image/png;base64,app1',
  });
  assert.equal(dup?.id, 'sig_app_1');

  store = updateSavedSignatureInStore(store, 'sig_app_1', 'approver', {
    name: 'លី វិសាល (កែ)',
    updatedAtMs: 300,
  });
  assert.equal(store.approver[0].name, 'លី វិសាល (កែ)');

  store = removeSavedSignatureFromStore(store, 'sig_app_1', 'approver');
  assert.equal(store.approver.length, 1);
  assert.equal(store.reporter.length, 1);
});

test('Word report export formats signer names in Khmer OS Muol Light shifted right by 1/3', () => {
  const html = buildWordExportHtml({
    meta: makeMeta({
      reportApprovalName: 'លី វិសាល',
      reportApprovalSignature: 'data:image/png;base64,app',
      organizerName: 'ចាន់ តារា',
      organizerSignature: 'data:image/png;base64,rep',
    }),
    entries: [],
    photos: [],
    language: 'km',
    scope: 'report',
  });
  assert.match(html, /width:\s*66\.667%/);
  assert.match(html, /width:\s*33\.333%;\s*white-space:\s*nowrap/);
  assert.match(html, /Khmer OS Muol Light/);
  assert.ok(html.includes('លី វិសាល'));
  assert.ok(html.includes('ចាន់ តារា'));
});

test('buildDuplicated helpers clone metadata, entries, and photos into an independent private room', () => {
  const sourceMeta = makeMeta({
    id: 'room_source_1',
    title: 'កិច្ចប្រជុំប្រចាំខែ',
    isPublicCheckIn: true,
    allowParticipantViewList: true,
    checkInOpenAtMs: 1000,
    checkInCloseAtMs: 2000,
    viewListOpenAtMs: 1000,
    viewListCloseAtMs: 3000,
    isDeleted: true,
    reportIntro: 'សេចក្តីផ្តើមដើម',
  });
  const dupMeta = buildDuplicatedSessionMeta(sourceMeta, 'room_copy_2', 'owner_2', {
    copySuffix: '(ចម្លង)',
    nowMs: 5000,
  });

  assert.equal(dupMeta.id, 'room_copy_2');
  assert.equal(dupMeta.ownerId, 'owner_2');
  assert.equal(dupMeta.title, 'កិច្ចប្រជុំប្រចាំខែ (ចម្លង)');
  assert.equal(dupMeta.reportIntro, 'សេចក្តីផ្តើមដើម');
  assert.equal(dupMeta.isPublicCheckIn, false);
  assert.equal(dupMeta.allowParticipantViewList, false);
  assert.equal(dupMeta.checkInOpenAtMs, 0);
  assert.equal(dupMeta.checkInCloseAtMs, 0);
  assert.equal(dupMeta.viewListOpenAtMs, 0);
  assert.equal(dupMeta.viewListCloseAtMs, 0);
  assert.equal(dupMeta.isDeleted, false);
  // Original untouched
  assert.equal(sourceMeta.id, 'room_source_1');
  assert.equal(sourceMeta.isPublicCheckIn, true);

  const sourceEntries: AttendanceEntry[] = [
    {
      id: 'entry_orig_1',
      sessionId: 'room_source_1',
      sessionOwnerId: 'owner_1',
      submittedBy: 'public_qr',
      fullName: 'សុខ សំណាង',
      gender: 'ប្រុស',
      role: 'មន្ត្រី',
      phone: '012345678',
      signature: 'data:image/png;base64,abc',
      createdAtMs: 100,
      updatedAtMs: 100,
    },
  ];
  const dupEntries = buildDuplicatedEntries(sourceEntries, 'room_copy_2', 'owner_2', 'owner_2', {
    nowMs: 5000,
  });
  assert.equal(dupEntries.length, 1);
  assert.notEqual(dupEntries[0].id, 'entry_orig_1');
  assert.equal(dupEntries[0].sessionId, 'room_copy_2');
  assert.equal(dupEntries[0].sessionOwnerId, 'owner_2');
  assert.equal(dupEntries[0].submittedBy, 'owner_2');
  assert.equal(dupEntries[0].fullName, 'សុខ សំណាង');

  const dupPhotos = buildDuplicatedPhotos(
    [
      {
        id: 'photo_orig_1',
        sessionId: 'room_source_1',
        ownerId: 'owner_1',
        dataUrl: 'data:image/jpeg;base64,xyz',
        caption: 'រូបទី១',
        createdAtMs: 200,
      },
    ],
    'room_copy_2',
    'owner_2',
    { nowMs: 5000 }
  );
  assert.equal(dupPhotos.length, 1);
  assert.notEqual(dupPhotos[0].id, 'photo_orig_1');
  assert.equal(dupPhotos[0].sessionId, 'room_copy_2');
  assert.equal(dupPhotos[0].ownerId, 'owner_2');
  assert.equal(dupPhotos[0].caption, 'រូបទី១');
});

