import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BLUEPRINT_LIMITS,
  buildAvailableRolesList,
  buildDefaultExportFileName,
  buildParticipantShareUrl,
  buildSocialShareMessage,
  buildWordExportHtml,
  calculateAttendanceStats,
  calculateRoleSummaries,
  canViewFullOrganizerWorkspace,
  computeReportSectionNumbers,
  createOfficialReportTemplateDefaults,
  dedupeEntriesById,
  filterAttendanceEntries,
  filterSavedSessions,
  formatReportDateForLanguage,
  generateSessionId,
  getAttendanceFieldErrors,
  getDefaultKhmerDate,
  isValidBlueprintId,
  mergeRolesInEntries,
  reassignEntriesRole,
  resolveReportViewData,
  sanitizeExportFileName,
  sanitizeSessionMetaForSave,
  toKhmerDigits,
  validateAttendanceInput,
} from './attendanceLogic';
import { getGenderDisplayLabel, getLocalizedRoleLabel } from './i18n';
import type { AttendanceEntry, SessionListItem, SessionMeta } from '../types/attendance';

function makeMeta(overrides: Partial<SessionMeta> = {}): SessionMeta {
  return {
    id: 'room_1',
    ownerId: 'u1',
    title: 'កិច្ចប្រជុំ',
    reportTitle: '',
    date: getDefaultKhmerDate(new Date('2026-12-03T00:00:00Z')),
    organizerName: 'សុខា',
    organizerRole: 'លេខាធិការ',
    organizerSignature: '',
    meetingReport: '',
    institutionHeader: '',
    reportLocation: '',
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
    reportLunarDate: '',
    reportSolarDate: '',
    reportApprovalTitle: '',
    reportApprovalName: '',
    reportApprovalSignature: '',
    reportReporterLabel: '',
    isPublicCheckIn: true,
    isDeleted: false,
    createdAtMs: 100,
    updatedAtMs: 200,
    ...overrides,
  };
}

const sampleEntries: AttendanceEntry[] = [
  {
    id: 'e1',
    sessionId: 'room_abc',
    sessionOwnerId: 'owner1',
    submittedBy: 'owner1',
    fullName: 'សុខ សំណាង',
    gender: 'ប្រុស',
    role: 'ប្រធានផ្នែក',
    phone: '012 345 678',
    signature: 'data:image/png;base64,AAA',
    createdAtMs: 1000,
    updatedAtMs: 1000,
  },
  {
    id: 'e2',
    sessionId: 'room_abc',
    sessionOwnerId: 'owner1',
    submittedBy: 'owner1',
    fullName: 'ចាន់ ដារ៉ា',
    gender: 'ស្រី',
    role: 'គ្រូបង្រៀន',
    phone: '098 111 222',
    signature: 'data:image/png;base64,BBB',
    createdAtMs: 2000,
    updatedAtMs: 2000,
  },
  {
    id: 'e3',
    sessionId: 'room_abc',
    sessionOwnerId: 'owner1',
    submittedBy: 'owner1',
    fullName: 'វណ្ណា រិទ្ធី',
    gender: 'ប្រុស',
    role: 'វិស្វករ',
    phone: '077 999 888',
    signature: 'data:image/png;base64,CCC',
    createdAtMs: 3000,
    updatedAtMs: 3000,
  },
  {
    id: 'e4',
    sessionId: 'room_abc',
    sessionOwnerId: 'owner1',
    submittedBy: 'owner1',
    fullName: 'សុភា ម៉ាលី',
    gender: 'ស្រី',
    role: 'គ្រូបង្រៀន ',
    phone: '011 222 333',
    signature: 'data:image/png;base64,DDD',
    createdAtMs: 4000,
    updatedAtMs: 4000,
  },
];

test('validateAttendanceInput rejects empty fields and oversized values', () => {
  assert.equal(
    validateAttendanceInput({
      fullName: '   ',
      gender: 'ប្រុស',
      role: 'គ្រូ',
      phone: '012',
      signature: 'data:image/png;base64,AAA',
    }).valid,
    false
  );

  assert.equal(
    validateAttendanceInput({
      fullName: 'សុខ',
      gender: 'ប្រុស',
      role: 'គ្រូ',
      phone: '012',
      signature: '',
    }).valid,
    false
  );

  assert.equal(
    validateAttendanceInput({
      fullName: 'ក'.repeat(BLUEPRINT_LIMITS.NAME_MAX + 1),
      gender: 'ស្រី',
      role: 'គ្រូ',
      phone: '012345678',
      signature: 'data:image/png;base64,AAA',
    }).valid,
    false
  );

  assert.equal(
    validateAttendanceInput({
      fullName: 'សុខ សំណាង',
      gender: 'ប្រុស',
      role: 'ប្រធានផ្នែក',
      phone: '012 345 678',
      signature: 'data:image/png;base64,AAA',
    }).valid,
    true
  );
});

test('canViewFullOrganizerWorkspace enforces admin approval and strict per-admin isolation', () => {
  // Participant who entered via QR link (not signed in) -> restricted
  assert.equal(
    canViewFullOrganizerWorkspace({
      isSignedInVerified: false,
      userUid: null,
      userEmail: null,
      isAdminUser: false,
      sessionOwnerId: 'local',
      enteredViaParticipantLink: true,
    }),
    false
  );

  // Different signed-in admin viewing someone else's session -> restricted (strict multi-tenant isolation)
  assert.equal(
    canViewFullOrganizerWorkspace({
      isSignedInVerified: true,
      userUid: 'other_user',
      userEmail: 'other@example.com',
      isAdminUser: true,
      sessionOwnerId: 'owner_uid',
      enteredViaParticipantLink: true,
    }),
    false
  );

  // Super Admin email still cannot cross into another admin's room
  assert.equal(
    canViewFullOrganizerWorkspace({
      isSignedInVerified: true,
      userUid: 'admin_uid',
      userEmail: 'nday7887@gmail.com',
      isAdminUser: true,
      sessionOwnerId: 'owner_uid',
      enteredViaParticipantLink: true,
    }),
    false
  );

  // Verified Google user who is NOT yet approved as Admin -> restricted even on own UID
  assert.equal(
    canViewFullOrganizerWorkspace({
      isSignedInVerified: true,
      userUid: 'pending_uid',
      userEmail: 'pending@example.com',
      isAdminUser: false,
      sessionOwnerId: 'pending_uid',
      enteredViaParticipantLink: false,
    }),
    false
  );

  // Signed-in verified approved admin viewing their own room -> full access
  assert.equal(
    canViewFullOrganizerWorkspace({
      isSignedInVerified: true,
      userUid: 'owner_uid',
      userEmail: 'org@example.com',
      isAdminUser: true,
      sessionOwnerId: 'owner_uid',
      enteredViaParticipantLink: false,
    }),
    true
  );

  // Super Admin viewing their own room -> full access
  assert.equal(
    canViewFullOrganizerWorkspace({
      isSignedInVerified: true,
      userUid: 'super_uid',
      userEmail: 'nday7887@gmail.com',
      sessionOwnerId: 'super_uid',
      enteredViaParticipantLink: false,
    }),
    true
  );

  // Unauthenticated browser opening main app -> must sign in as admin first (no local bypass)
  assert.equal(
    canViewFullOrganizerWorkspace({
      isSignedInVerified: false,
      userUid: null,
      userEmail: null,
      isAdminUser: false,
      sessionOwnerId: 'local',
      enteredViaParticipantLink: false,
    }),
    false
  );
});

test('calculateAttendanceStats computes total, male, and female counts accurately', () => {
  assert.deepEqual(calculateAttendanceStats(sampleEntries), {
    total: 4,
    male: 2,
    female: 2,
  });
  assert.deepEqual(calculateAttendanceStats([]), {
    total: 0,
    male: 0,
    female: 0,
  });
});

test('calculateRoleSummaries groups by trimmed role and reports female count accurately', () => {
  const summaries = calculateRoleSummaries(sampleEntries);
  assert.equal(summaries.length, 3);
  assert.deepEqual(summaries[0], {
    role: 'គ្រូបង្រៀន',
    total: 2,
    male: 0,
    female: 2,
  });
  assert.deepEqual(calculateRoleSummaries([]), []);
});

test('filterAttendanceEntries filters by search query, gender, and roleFilter', () => {
  assert.equal(filterAttendanceEntries(sampleEntries, 'ដារ៉ា').length, 1);
  assert.equal(filterAttendanceEntries(sampleEntries, '077').length, 1);
  assert.equal(filterAttendanceEntries(sampleEntries, '', 'ស្រី').length, 2);
  assert.equal(filterAttendanceEntries(sampleEntries, '', 'ប្រុស').length, 2);
  assert.equal(filterAttendanceEntries(sampleEntries, '', 'ALL', 'គ្រូបង្រៀន').length, 2);
});

test('generateSessionId produces blueprint-compliant IDs', () => {
  const id = generateSessionId();
  assert.equal(isValidBlueprintId(id), true);
  assert.equal(isValidBlueprintId('invalid id with spaces!'), false);
});

test('toKhmerDigits converts ASCII digits to Khmer numerals', () => {
  assert.equal(toKhmerDigits(95), '៩៥');
  assert.equal(toKhmerDigits('2026'), '២០២៦');
});

test('buildParticipantShareUrl produces compact short link with s and p=1', () => {
  const urlStr = buildParticipantShareUrl('https://example.com/?foo=1#hash', {
    sessionId: 'room_test_1',
    title: 'កិច្ចប្រជុំប្រចាំខែ',
    location: 'សាលប្រជុំធំ',
    date: 'ថ្ងៃទី៣ ខែធ្នូ ឆ្នាំ២០២៦',
  });
  const parsed = new URL(urlStr);
  assert.equal(urlStr, 'https://example.com/?s=room_test_1&p=1');
  assert.equal(parsed.searchParams.get('s'), 'room_test_1');
  assert.equal(parsed.searchParams.get('p'), '1');
  assert.equal(parsed.searchParams.get('title'), null);
  assert.equal(parsed.searchParams.get('location'), null);
  assert.equal(parsed.searchParams.get('date'), null);
});

test('sanitizeSessionMetaForSave clamps oversized strings to blueprint limits', () => {
  const rawMeta = makeMeta({
    title: 'ត'.repeat(300),
    organizerName: 'ឈ'.repeat(200),
    meetingReport: 'ម'.repeat(6000),
    reportObjectives: 'គ'.repeat(3000),
  });
  const sanitized = sanitizeSessionMetaForSave(rawMeta);
  assert.equal(sanitized.title.length, BLUEPRINT_LIMITS.TITLE_MAX);
  assert.equal(sanitized.organizerName.length, BLUEPRINT_LIMITS.NAME_MAX);
  assert.equal(sanitized.meetingReport.length, BLUEPRINT_LIMITS.REPORT_MAX);
  assert.equal(sanitized.reportObjectives.length, BLUEPRINT_LIMITS.SECTION_MAX);
});

test('buildWordExportHtml includes Cambodian official report structure, Khmer numerals, role summary, and escapes XSS', () => {
  const templatePatch = createOfficialReportTemplateDefaults(makeMeta());
  const html = buildWordExportHtml({
    meta: makeMeta({
      ...templatePatch,
      title: 'កិច្ចប្រជុំ <script>alert(1)</script>',
    }),
    entries: sampleEntries,
    photos: [],
  });
  assert.match(html, /ព្រះរាជាណាចក្រកម្ពុជា/);
  assert.match(html, /របាយការណ៍/);
  assert.match(html, /I\. គោលបំណង/);
  assert.match(html, /II\. សមាសភាពចូលរួម/);
  assert.match(html, /IX\. សេចក្តីសន្និដ្ឋាន/);
  assert.match(html, /បានឃើញ និងឯកភាព/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /សរុបអ្នកចូលរួម៖ ៤ នាក់/);
  assert.match(html, /តារាងសមាសភាពចូលរួម/);
  assert.match(html, /គ្រូបង្រៀន/);
  assert.match(html, /២ នាក់/);
  assert.match(html, /'Khmer OS Muol Light'/);
  assert.match(html, /font-size: 12pt/);
  assert.match(html, /font-size: 11pt/);
  assert.match(html, /'Khmer OS Battambang'/);
  assert.match(html, /font-size: 10pt/);
});

test('bilingual Khmer and English switcher maps validation, gender, roles, templates, and Word export cleanly', () => {
  assert.equal(getGenderDisplayLabel('ប្រុស', 'en'), 'Male');
  assert.equal(getGenderDisplayLabel('ស្រី', 'en'), 'Female');
  assert.equal(getGenderDisplayLabel('ស្រី', 'km'), 'ស្រី');

  assert.equal(getLocalizedRoleLabel('គ្រូបង្រៀន ', 'en'), 'Teacher');
  assert.equal(getLocalizedRoleLabel('វិស្វករ', 'en'), 'Engineer');
  assert.equal(getLocalizedRoleLabel('Custom Role', 'en'), 'Custom Role');

  const enInvalid = validateAttendanceInput(
    {
      fullName: ' ',
      gender: 'ប្រុស',
      role: 'Teacher',
      phone: '012',
      signature: 'data:image/png;base64,AAA',
    },
    'en'
  );
  assert.equal(enInvalid.valid, false);
  assert.match(enInvalid.error || '', /Please enter full name!/);

  const kmTemplatePatch = createOfficialReportTemplateDefaults(
    makeMeta({ title: 'បញ្ជីវត្តមានអ្នកចូលរួមកិច្ចប្រជុំ' }),
    'km'
  );
  const kmMeta = makeMeta({
    title: 'បញ្ជីវត្តមានអ្នកចូលរួមកិច្ចប្រជុំ',
    ...kmTemplatePatch,
  });

  // Switching standard Khmer template to English resolves standard headings, date, & template sections cleanly
  assert.equal(formatReportDateForLanguage('ថ្ងៃទី4 ខែធ្នូ ឆ្នាំ2026', 'en'), 'December 4, 2026');
  assert.equal(formatReportDateForLanguage('December 4, 2026', 'km'), 'ថ្ងៃទី4 ខែធ្នូ ឆ្នាំ2026');

  const resolvedEn = resolveReportViewData(kmMeta, 'en');
  assert.equal(resolvedEn.title, 'Meeting Attendance List');
  assert.equal(resolvedEn.date, 'December 3, 2026');
  assert.match(resolvedEn.reportIntro, /December 3, 2026/);
  assert.equal(resolvedEn.institutionLines[0], 'Ministry of Education, Youth and Sport');
  assert.match(resolvedEn.reportObjectives, /Participants will gain practical skills/);
  assert.equal(resolvedEn.reportApprovalTitle, 'Management Committee');

  const enHtml = buildWordExportHtml({
    meta: kmMeta,
    entries: sampleEntries,
    photos: [],
    language: 'en',
  });

  assert.match(enHtml, /KINGDOM OF CAMBODIA/);
  assert.match(enHtml, /NATION RELIGION KING/);
  assert.match(enHtml, /REPORT/);
  assert.match(enHtml, /I\. Objectives:/);
  assert.match(enHtml, /II\. Participant Composition/);
  assert.match(enHtml, /IX\. Conclusion/);
  assert.match(enHtml, /Seen and Approved/);
  assert.match(enHtml, /Teacher/);
  assert.match(enHtml, /Total 2/);
  assert.match(enHtml, /Female/);
  assert.match(enHtml, /Male/);

  // Direct English template insertion preserves custom user edits while replacing defaults
  const enTemplatePatch = createOfficialReportTemplateDefaults(
    makeMeta({ title: 'Custom School Summit', reportObjectives: '' }),
    'en'
  );
  assert.match(enTemplatePatch.reportObjectives || '', /Participants will gain practical skills/);
});

test('nation motto renders at 11pt, approver signature & reportTitle render in report and appendix', () => {
  const sampleSig = 'data:image/png;base64,APPROVER_SIG_TEST';
  const samplePhoto = 'data:image/jpeg;base64,PHOTO_TEST';
  const baseMeta = makeMeta({
    title: 'បន្ទប់ប្រជុំទី១',
    reportTitle: 'សិក្ខាសាលាផ្សព្វផ្សាយគម្រូរបាយការណ៍ផ្លូវការ',
    reportApprovalName: 'ឯកឧត្តម គណៈប្រធាន',
    reportApprovalSignature: sampleSig,
    reportObjectives: 'ពង្រឹងគុណភាពអប់រំ',
  });
  const resolved = resolveReportViewData(baseMeta, 'km');
  assert.equal(resolved.attendanceTitle, 'បន្ទប់ប្រជុំទី១');
  assert.equal(resolved.title, 'សិក្ខាសាលាផ្សព្វផ្សាយគម្រូរបាយការណ៍ផ្លូវការ');
  assert.equal(resolved.linkedProgramTitle, 'សិក្ខាសាលាផ្សព្វផ្សាយគម្រូរបាយការណ៍ផ្លូវការ');
  assert.equal(resolved.reportApprovalName, 'ឯកឧត្តម គណៈប្រធាន');

  const html = buildWordExportHtml({
    meta: baseMeta,
    entries: sampleEntries,
    photos: [
      {
        id: 'p1',
        sessionId: 'room_1',
        ownerId: 'u1',
        dataUrl: samplePhoto,
        caption: 'រូបភាពសកម្មភាពទី ១',
        createdAtMs: 100,
      },
    ],
    language: 'km',
  });

  // Nation motto specifically uses 11pt while Kingdom stays 12pt
  assert.match(
    html,
    /font-size:\s*11pt;[^>]*>ជាតិ សាសនា ព្រះមហាក្សត្រ<\/p>/
  );
  assert.match(
    html,
    /font-size:\s*12pt;[^>]*>ព្រះរាជាណាចក្រកម្ពុជា<\/p>/
  );
  // Approver signature image & name in Word export
  assert.ok(html.includes(sampleSig));
  assert.ok(html.includes('ឯកឧត្តម គណៈប្រធាន'));
  // Attendance list keeps its own attendanceTitle separately from reportTitle
  assert.ok(html.includes('បន្ទប់ប្រជុំទី១'));
  // Program / meeting title appears inside Official Report, Appendix, and linked Attendance List
  const occurrences = html.split('សិក្ខាសាលាផ្សព្វផ្សាយគម្រូរបាយការណ៍ផ្លូវការ').length - 1;
  assert.ok(occurrences >= 3, `Expected reportTitle in title tag, report, appendix, and attendance list; got ${occurrences}`);

  const attendanceOnlyDifferentHtml = buildWordExportHtml({
    meta: makeMeta({
      title: 'បញ្ជីវត្តមានសម្រាប់វគ្គបណ្តុះបណ្តាល',
      reportTitle: 'សិក្ខាសាលាផ្សព្វផ្សាយគម្រូរបាយការណ៍ផ្លូវការ',
    }),
    entries: sampleEntries,
    photos: [],
    language: 'km',
    scope: 'attendance',
  });
  assert.ok(attendanceOnlyDifferentHtml.includes('បញ្ជីវត្តមានសម្រាប់វគ្គបណ្តុះបណ្តាល'));
  assert.ok(attendanceOnlyDifferentHtml.includes('សិក្ខាសាលាផ្សព្វផ្សាយគម្រូរបាយការណ៍ផ្លូវការ'));
});

test('sanitizeSessionMetaForSave clamps new reportTitle and approver fields', () => {
  const sanitized = sanitizeSessionMetaForSave(
    makeMeta({
      reportTitle: 'ច'.repeat(250),
      reportApprovalName: 'អ'.repeat(200),
      reportApprovalSignature: 'x'.repeat(BLUEPRINT_LIMITS.SIGNATURE_MAX + 50),
      isDeleted: true,
    })
  );
  assert.equal(sanitized.reportTitle.length, BLUEPRINT_LIMITS.TITLE_MAX);
  assert.equal(sanitized.reportApprovalName.length, BLUEPRINT_LIMITS.NAME_MAX);
  assert.equal(sanitized.reportApprovalSignature.length, BLUEPRINT_LIMITS.SIGNATURE_MAX);
  assert.equal(sanitized.isDeleted, true);
});

test('filterSavedSessions filters active vs trash and matches title, date, or room ID', () => {
  const list: SessionListItem[] = [
    { id: 'room_alpha', title: 'កិច្ចប្រជុំប្រចាំខែ', date: 'ថ្ងៃទី4 ខែធ្នូ ឆ្នាំ2026', updatedAtMs: 10, isDeleted: false },
    { id: 'room_beta', title: 'សិក្ខាសាលា STEM', date: 'December 4, 2026', updatedAtMs: 20, isDeleted: true, deletedAtMs: 30 },
    { id: 'room_gamma', title: 'ប្រជុំគណៈគ្រប់គ្រង', date: '2026-12-05', updatedAtMs: 40 },
  ];
  assert.equal(filterSavedSessions(list, '', false).length, 2);
  assert.equal(filterSavedSessions(list, '', true).length, 1);
  assert.equal(filterSavedSessions(list, 'alpha', false).length, 1);
  assert.equal(filterSavedSessions(list, 'សិក្ខាសាលា', false).length, 0);
  assert.equal(filterSavedSessions(list, 'stem', true).length, 1);
  assert.equal(filterSavedSessions(list, '2026-12-05', false)[0]?.id, 'room_gamma');
});

test('buildDefaultExportFileName prefers reportTitle over room title and sanitizes unsafe characters', () => {
  assert.equal(
    buildDefaultExportFileName(
      makeMeta({
        title: 'បន្ទប់ទី១',
        reportTitle: 'សិក្ខាសាលា៖ ផ្សព្វផ្សាយ/គម្រូរបាយការណ៍*២០២៦.doc',
      }),
      'km'
    ),
    'សិក្ខាសាលា៖ ផ្សព្វផ្សាយ គម្រូរបាយការណ៍ ២០២៦'
  );

  assert.equal(
    buildDefaultExportFileName(
      makeMeta({
        title: 'កិច្ចប្រជុំប្រចាំខែ',
        reportTitle: '',
      }),
      'km'
    ),
    'កិច្ចប្រជុំប្រចាំខែ'
  );

  assert.equal(
    buildDefaultExportFileName(
      makeMeta({
        title: 'បញ្ជីវត្តមានអ្នកចូលរួមកិច្ចប្រជុំ',
        reportTitle: '',
      }),
      'en'
    ),
    'Meeting Attendance List'
  );

  assert.equal(sanitizeExportFileName('   ...///:::.xlsx  ', 'Fallback'), 'Fallback');
});

test('buildDefaultExportFileName appends distinct section suffix for attendance and report scopes', () => {
  const meta = makeMeta({
    title: 'កិច្ចប្រជុំបច្ចេកទេស',
    reportTitle: 'សិក្ខាសាលាផ្សព្វផ្សាយផ្លូវការ',
  });
  assert.equal(buildDefaultExportFileName(meta, 'km', 'both'), 'សិក្ខាសាលាផ្សព្វផ្សាយផ្លូវការ');
  assert.equal(
    buildDefaultExportFileName(meta, 'km', 'attendance'),
    'សិក្ខាសាលាផ្សព្វផ្សាយផ្លូវការ - បញ្ជីវត្តមាន'
  );
  assert.equal(
    buildDefaultExportFileName(meta, 'km', 'report'),
    'សិក្ខាសាលាផ្សព្វផ្សាយផ្លូវការ - របាយការណ៍'
  );
  assert.equal(
    buildDefaultExportFileName(makeMeta({ title: 'Meeting', reportTitle: '' }), 'en', 'attendance'),
    'Meeting - Attendance List'
  );
  assert.equal(
    buildDefaultExportFileName(makeMeta({ title: 'Meeting', reportTitle: '' }), 'en', 'report'),
    'Meeting - Report'
  );
});

test('buildWordExportHtml isolates attendance, report, and combined sections accurately per scope', () => {
  const templatePatch = createOfficialReportTemplateDefaults(makeMeta());
  const meta = makeMeta({ ...templatePatch, title: 'សិក្ខាសាលា STEM' });

  const attendanceOnlyHtml = buildWordExportHtml({
    meta,
    entries: sampleEntries,
    photos: [],
    language: 'km',
    scope: 'attendance',
  });
  assert.match(attendanceOnlyHtml, /សិក្ខាសាលា STEM/);
  assert.match(attendanceOnlyHtml, /សរុបតាមតួនាទី និងមុខរបរ/);
  assert.doesNotMatch(attendanceOnlyHtml, /I\. គោលបំណង/);

  const reportOnlyHtml = buildWordExportHtml({
    meta,
    entries: sampleEntries,
    photos: [],
    language: 'km',
    scope: 'report',
  });
  assert.match(reportOnlyHtml, /I\. គោលបំណង/);
  assert.match(reportOnlyHtml, /IX\. សេចក្តីសន្និដ្ឋាន/);
  assert.match(reportOnlyHtml, /តារាងសមាសភាពចូលរួម/);
  assert.doesNotMatch(reportOnlyHtml, /012 345 678/);

  const combinedHtml = buildWordExportHtml({
    meta,
    entries: sampleEntries,
    photos: [],
    language: 'km',
    scope: 'both',
  });
  assert.match(combinedHtml, /I\. គោលបំណង/);
  assert.match(combinedHtml, /012 345 678/);
});

test('sanitizeSessionMetaForSave preserves explicit false for allowParticipantViewList and isPublicCheckIn', () => {
  const locked = sanitizeSessionMetaForSave(
    makeMeta({ isPublicCheckIn: false, allowParticipantViewList: false })
  );
  assert.equal(locked.isPublicCheckIn, false);
  assert.equal(locked.allowParticipantViewList, false);

  const defaulted = sanitizeSessionMetaForSave(
    makeMeta({ isPublicCheckIn: true, allowParticipantViewList: undefined })
  );
  assert.equal(defaulted.isPublicCheckIn, true);
  assert.equal(defaulted.allowParticipantViewList, true);
});

test('buildAvailableRolesList deduplicates case-insensitively across session entries and custom roles', () => {
  const list = buildAvailableRolesList(sampleEntries, [
    'គ្រូបង្រៀន',
    'នាយកសាលា',
    '  នាយកសាលា  ',
    'អ្នកសម្របសម្រួល',
  ]);
  assert.deepEqual(list, [
    'គ្រូបង្រៀន',
    'ប្រធានផ្នែក',
    'វិស្វករ',
    'នាយកសាលា',
    'អ្នកសម្របសម្រួល',
  ]);
});

test('mergeRolesInEntries consolidates multiple similar roles into a target role cleanly', () => {
  const mixedEntries: AttendanceEntry[] = [
    ...sampleEntries,
    {
      ...sampleEntries[0],
      id: 'e5',
      fullName: 'ណារី',
      role: 'គ្រូបឋម',
      gender: 'ស្រី',
    },
  ];
  const { nextEntries, updatedEntries } = mergeRolesInEntries(
    mixedEntries,
    ['គ្រូបង្រៀន', 'គ្រូបឋម'],
    'លោកគ្រូ/អ្នកគ្រូ',
    99999
  );
  assert.equal(updatedEntries.length, 3);
  assert.equal(nextEntries.filter((e) => e.role === 'លោកគ្រូ/អ្នកគ្រូ').length, 3);
  assert.equal(nextEntries.find((e) => e.id === 'e3')?.role, 'វិស្វករ');
  assert.equal(updatedEntries[0]?.updatedAtMs, 99999);

  // Re-merging exact same single role produces 0 changes
  const noop = mergeRolesInEntries(nextEntries, ['វិស្វករ'], 'វិស្វករ');
  assert.equal(noop.updatedEntries.length, 0);
});

test('reassignEntriesRole updates only selected entry IDs to target role', () => {
  const { nextEntries, updatedEntries } = reassignEntriesRole(
    sampleEntries,
    ['e1', 'e3'],
    'គណៈគ្រប់គ្រង',
    55555
  );
  assert.equal(updatedEntries.length, 2);
  assert.equal(nextEntries.find((e) => e.id === 'e1')?.role, 'គណៈគ្រប់គ្រង');
  assert.equal(nextEntries.find((e) => e.id === 'e3')?.role, 'គណៈគ្រប់គ្រង');
  assert.equal(nextEntries.find((e) => e.id === 'e2')?.role, 'គ្រូបង្រៀន');
});

test('computeReportSectionNumbers skips empty sections and numbers sequentially', () => {
  const full = computeReportSectionNumbers(
    {
      reportObjectives: 'obj',
      reportProcess: 'proc',
      reportStrengths: 'good',
      reportImprovements: 'fix',
      reportChallenges: 'chal',
      reportSolutions: 'sol',
      reportSuggestions: 'sug',
      reportNextSteps: 'next',
      reportConclusion: 'end',
    },
    'km'
  );
  assert.equal(full.objectives, 'I');
  assert.equal(full.composition, 'II');
  assert.equal(full.process, 'III');
  assert.equal(full.achievements, 'IV');
  assert.equal(full.strengthsSub, '១');
  assert.equal(full.improvementsSub, '២');
  assert.equal(full.challenges, 'V');
  assert.equal(full.solutions, 'VI');
  assert.equal(full.suggestions, 'VII');
  assert.equal(full.nextSteps, 'VIII');
  assert.equal(full.conclusion, 'IX');

  // When Section III (process) is empty, achievements becomes III, challenges IV, solutions V
  const missingProcess = computeReportSectionNumbers(
    {
      reportObjectives: 'obj',
      reportProcess: '   ',
      reportStrengths: 'good',
      reportImprovements: 'fix',
      reportChallenges: 'chal',
      reportSolutions: 'sol',
      reportSuggestions: '',
      reportNextSteps: '',
      reportConclusion: '',
    },
    'km'
  );
  assert.equal(missingProcess.objectives, 'I');
  assert.equal(missingProcess.composition, 'II');
  assert.equal(missingProcess.process, null);
  assert.equal(missingProcess.achievements, 'III');
  assert.equal(missingProcess.challenges, 'IV');
  assert.equal(missingProcess.solutions, 'V');
  assert.equal(missingProcess.suggestions, null);
  assert.equal(missingProcess.nextSteps, null);
  assert.equal(missingProcess.conclusion, null);

  // When objectives and strengths are empty, composition becomes I and improvements sub-number becomes ១ (KM) / 1 (EN)
  const sparseKm = computeReportSectionNumbers(
    {
      reportObjectives: '',
      reportProcess: '',
      reportStrengths: '',
      reportImprovements: 'only improve',
      reportChallenges: '',
      reportSolutions: '',
      reportSuggestions: '',
      reportNextSteps: '',
      reportConclusion: 'done',
    },
    'km'
  );
  assert.equal(sparseKm.objectives, null);
  assert.equal(sparseKm.composition, 'I');
  assert.equal(sparseKm.achievements, 'II');
  assert.equal(sparseKm.strengthsSub, null);
  assert.equal(sparseKm.improvementsSub, '១');
  assert.equal(sparseKm.conclusion, 'III');

  const sparseEn = computeReportSectionNumbers(
    {
      reportObjectives: '',
      reportProcess: '',
      reportStrengths: '',
      reportImprovements: 'only improve',
      reportChallenges: '',
      reportSolutions: '',
      reportSuggestions: '',
      reportNextSteps: '',
      reportConclusion: '',
    },
    'en'
  );
  assert.equal(sparseEn.improvementsSub, '1');
});

test('Khmer report displays Khmer numerals in solar date and Word export skips empty Roman numerals', () => {
  const customMeta = makeMeta({
    date: 'ថ្ងៃទី24 ខែធ្នូ ឆ្នាំ2026',
    reportObjectives: 'គោលបំណងសាកល្បង',
    reportProcess: '',
    reportStrengths: 'ចំណុចល្អ',
    reportImprovements: 'ចំណុចកែលម្អ',
    reportChallenges: 'បញ្ហាប្រឈម',
    reportSolutions: 'ដំណោះស្រាយ',
    reportSolarDate: 'ភ្នំពេញ, ត្រូវនឹងថ្ងៃទី24 ខែធ្នូ ឆ្នាំ2026',
  });

  const kmResolved = resolveReportViewData(customMeta, 'km');
  assert.equal(kmResolved.date, 'ថ្ងៃទី២៤ ខែធ្នូ ឆ្នាំ២០២៦');
  assert.equal(kmResolved.reportSolarDate, 'ភ្នំពេញ, ត្រូវនឹងថ្ងៃទី២៤ ខែធ្នូ ឆ្នាំ២០២៦');

  const enResolved = resolveReportViewData(
    makeMeta({
      date: 'December 24, 2026',
      reportSolarDate: 'Phnom Penh, December 24, 2026',
    }),
    'en'
  );
  assert.equal(enResolved.date, 'December 24, 2026');
  assert.equal(enResolved.reportSolarDate, 'Phnom Penh, December 24, 2026');

  const kmDefaultPatch = createOfficialReportTemplateDefaults(
    makeMeta({ date: 'ថ្ងៃទី24 ខែធ្នូ ឆ្នាំ2026' }),
    'km'
  );
  assert.equal(kmDefaultPatch.reportSolarDate, '..............., ត្រូវនឹងថ្ងៃទី២៤ ខែធ្នូ ឆ្នាំ២០២៦');

  const html = buildWordExportHtml({
    meta: customMeta,
    entries: sampleEntries,
    photos: [],
    language: 'km',
  });
  assert.match(html, /I\.\s*គោលបំណង/);
  assert.match(html, /II\.\s*សមាសភាពចូលរួម/);
  assert.doesNotMatch(html, /ដំណើរការប្រព្រឹត្តទៅ/);
  assert.match(html, /III\.\s*លទ្ធផលសម្រេចបាន/);
  assert.match(html, /IV\.\s*បញ្ហាប្រឈម/);
  assert.match(html, /V\.\s*ដំណោះស្រាយ/);
  assert.ok(html.includes('ភ្នំពេញ, ត្រូវនឹងថ្ងៃទី២៤ ខែធ្នូ ឆ្នាំ២០២៦'));
});

test('sanitizeExportFileName strips trailing .pdf, .doc, and .xlsx extensions without duplication', () => {
  assert.equal(sanitizeExportFileName('របាយការណ៍ប្រចាំខែ.pdf', 'fallback'), 'របាយការណ៍ប្រចាំខែ');
  assert.equal(sanitizeExportFileName('Meeting Report.PDF', 'fallback'), 'Meeting Report');
  assert.equal(sanitizeExportFileName('Attendance.docx', 'fallback'), 'Attendance');
  assert.equal(sanitizeExportFileName('Roster.xlsx', 'fallback'), 'Roster');
});

test('getAttendanceFieldErrors lists every missing field cleanly in Khmer and English while preserving signature validity', () => {
  const kmResult = getAttendanceFieldErrors(
    {
      fullName: '  ',
      gender: 'ប្រុស',
      role: '',
      phone: '',
      signature: 'data:image/png;base64,VALID',
    },
    'km'
  );
  assert.equal(kmResult.valid, false);
  assert.equal(kmResult.firstErrorKey, 'fullName');
  assert.deepEqual(kmResult.missingLabels, ['ឈ្មោះពេញ', 'តួនាទី ឬមុខរបរ', 'លេខទូរស័ព្ទ']);
  assert.equal(kmResult.fieldErrors.signature, undefined);
  assert.ok(kmResult.summaryError?.includes('ឈ្មោះពេញ'));

  const enResult = getAttendanceFieldErrors(
    {
      fullName: 'Sokha',
      gender: 'ស្រី',
      role: 'Teacher',
      phone: '',
      signature: '',
    },
    'en'
  );
  assert.equal(enResult.valid, false);
  assert.equal(enResult.firstErrorKey, 'phone');
  assert.deepEqual(enResult.missingLabels, ['Phone Number', 'Digital Signature']);

  const ok = getAttendanceFieldErrors(
    {
      fullName: 'Sokha',
      gender: 'ស្រី',
      role: 'Teacher',
      phone: '012345678',
      signature: 'data:image/png;base64,OK',
    },
    'km'
  );
  assert.equal(ok.valid, true);
  assert.deepEqual(ok.missingLabels, []);
});

test('dedupeEntriesById removes duplicate entry IDs and keeps the latest updatedAtMs version', () => {
  const older = { ...sampleEntries[0], id: 'entry_dup', fullName: 'Old Name', updatedAtMs: 100 };
  const newer = { ...sampleEntries[0], id: 'entry_dup', fullName: 'New Name', updatedAtMs: 200 };
  const other = { ...sampleEntries[1], id: 'entry_other' };

  const deduped = dedupeEntriesById([older, other, newer]);
  assert.equal(deduped.length, 2);
  assert.equal(deduped[0].id, 'entry_dup');
  assert.equal(deduped[0].fullName, 'New Name');
  assert.equal(deduped[1].id, 'entry_other');
});

test('buildSocialShareMessage formats meeting title, location, date, and compact short share URL', () => {
  const url = buildParticipantShareUrl('https://example.com/?foo=bar', {
    sessionId: 'room_123',
    title: 'កិច្ចប្រជុំប្រចាំខែ',
    location: 'សាលប្រជុំធំ',
    date: 'ថ្ងៃទី២៤ ខែធ្នូ ឆ្នាំ២០២៦',
  });
  assert.equal(url, 'https://example.com/?s=room_123&p=1');

  const kmMsg = buildSocialShareMessage({
    title: 'កិច្ចប្រជុំប្រចាំខែ',
    location: 'សាលប្រជុំធំ',
    date: 'ថ្ងៃទី២៤ ខែធ្នូ ឆ្នាំ២០២៦',
    shareUrl: url,
    language: 'km',
  });
  assert.ok(kmMsg.includes('ប្រព័ន្ធចុះវត្តមានឌីជីថល'));
  assert.ok(kmMsg.includes('កិច្ចប្រជុំ: កិច្ចប្រជុំប្រចាំខែ'));
  assert.ok(kmMsg.includes('ទីតាំង: សាលប្រជុំធំ'));
  assert.ok(kmMsg.includes('កាលបរិច្ឆេទ: ថ្ងៃទី២៤ ខែធ្នូ ឆ្នាំ២០២៦'));
  assert.ok(kmMsg.includes(url));

  const enMsg = buildSocialShareMessage({
    title: 'Monthly Meeting',
    shareUrl: 'https://example.com/?s=room_123&p=1',
    language: 'en',
  });
  assert.ok(enMsg.includes('Digital Attendance System'));
  assert.ok(enMsg.includes('Meeting: Monthly Meeting'));
  assert.ok(!enMsg.includes('Location:'));
});

test('computePdfPageSlices never slices inside photos or text and keeps headings attached to next content', async () => {
  const { computePdfPageSlices } = await import('./exporters');

  // Simulate 5 photo rows (each 240px tall with 10px gap) inside a 1000px page height
  const photoBlocks = Array.from({ length: 5 }, (_, i) => ({
    top: i * 250,
    bottom: i * 250 + 240,
  }));
  const photoSlices = computePdfPageSlices({
    totalHeightPx: 1240,
    maxPageHeightPx: 1000,
    blocks: photoBlocks,
  });
  assert.equal(photoSlices.length, 2);
  // First page must end cleanly in the gap AFTER row 4 (990..1000), never slicing row 5 (1000..1240)
  assert.ok(photoSlices[0].endY >= 990 && photoSlices[0].endY <= 1000);
  assert.equal(photoSlices[1].startY, photoSlices[0].endY);
  assert.equal(photoSlices[1].endY, 1240);

  // Simulate a photo row straddling the 1000px boundary (800..1080) -> whole row moves to page 2!
  const straddleBlocks = [
    { top: 0, bottom: 260 },
    { top: 270, bottom: 530 },
    { top: 540, bottom: 790 },
    { top: 800, bottom: 1080 },
    { top: 1090, bottom: 1350 },
  ];
  const straddleSlices = computePdfPageSlices({
    totalHeightPx: 1350,
    maxPageHeightPx: 1000,
    blocks: straddleBlocks,
  });
  assert.equal(straddleSlices.length, 2);
  assert.ok(straddleSlices[0].endY >= 790 && straddleSlices[0].endY <= 800);

  // Simulate orphaned heading "VI. សំណូមពរ" (940..970) whose paragraph starts at 980..1040 -> heading moves to page 2!
  const headingBlocks = [
    { top: 0, bottom: 900 },
    { top: 940, bottom: 970, keepWithNext: true },
    { top: 980, bottom: 1040 },
    { top: 1050, bottom: 1120 },
  ];
  const headingSlices = computePdfPageSlices({
    totalHeightPx: 1120,
    maxPageHeightPx: 1000,
    blocks: headingBlocks,
  });
  assert.equal(headingSlices.length, 2);
  assert.ok(headingSlices[0].endY >= 900 && headingSlices[0].endY <= 940);
  assert.ok(headingSlices[1].startY <= 940);
});

test('injectSocialMetaTags sets absolute og:image URL and safely escapes meeting metadata', async () => {
  const { injectSocialMetaTags } = await import('../../server');
  const html = [
    '<title>Default</title>',
    '<meta name="description" content="Default" />',
    '<meta property="og:url" content="./" />',
    '<meta property="og:title" content="Default" />',
    '<meta property="og:description" content="Default" />',
    '<meta property="og:image" content="./og-share.png" />',
    '<meta property="og:image:secure_url" content="./og-share.png" />',
    '<meta property="og:image:alt" content="Default" />',
    '<meta name="twitter:title" content="Default" />',
    '<meta name="twitter:description" content="Default" />',
    '<meta name="twitter:image" content="./og-share.png" />',
  ].join('\n');

  const out = injectSocialMetaTags(html, {
    origin: 'https://app.example.com/',
    pageUrl: 'https://app.example.com/?s=room_1&p=1',
    title: 'ប្រជុំ <script>"xss"</script>',
    location: 'ភ្នំពេញ',
    date: '២៤ ធ្នូ ២០២៦',
  });

  assert.ok(out.includes('content="https://app.example.com/og-share.png"'));
  assert.ok(out.includes('📍 ភ្នំពេញ'));
  assert.ok(out.includes('📅 ២៤ ធ្នូ ២០២៦'));
  assert.ok(!out.includes('<script>'));
  assert.ok(out.includes('&lt;script&gt;&quot;xss&quot;&lt;/script&gt;'));
});

test('calculateRoleSummaries sorts accurately across count_desc, alpha_asc, hierarchy, and custom modes', () => {
  const mk = (id: string, role: string, gender: 'ប្រុស' | 'ស្រី' = 'ប្រុស'): AttendanceEntry => ({
    ...sampleEntries[0],
    id,
    role,
    gender,
  });
  const testEntries: AttendanceEntry[] = [
    mk('1', 'គ្រូបង្រៀន', 'ស្រី'),
    mk('2', 'គ្រូបង្រៀន', 'ស្រី'),
    mk('3', 'គ្រូបង្រៀន', 'ប្រុស'),
    mk('4', 'គ.គ.ស.', 'ប្រុស'),
    mk('5', 'គ.គ.ស.', 'ស្រី'),
    mk('6', 'នាយករង', 'ប្រុស'),
    mk('7', 'នាយកសាលា', 'ប្រុស'),
    mk('8', 'បណ្ណារក្ស', 'ស្រី'),
  ];

  // 1. Default count descending
  assert.deepEqual(
    calculateRoleSummaries(testEntries, { mode: 'count_desc', customOrder: [] }).map((r) => r.role),
    ['គ្រូបង្រៀន', 'គ.គ.ស.', 'បណ្ណារក្ស', 'នាយករង', 'នាយកសាលា']
  );

  // 2. Hierarchy puts Principal before Vice Principal before Teacher before Librarian before Committee
  assert.deepEqual(
    calculateRoleSummaries(testEntries, { mode: 'hierarchy', customOrder: [] }).map((r) => r.role),
    ['នាយកសាលា', 'នាយករង', 'គ្រូបង្រៀន', 'បណ្ណារក្ស', 'គ.គ.ស.']
  );

  // 3. Alphabetical (Khmer locale)
  const alphaRoles = calculateRoleSummaries(testEntries, { mode: 'alpha_asc', customOrder: [] }).map(
    (r) => r.role
  );
  assert.equal(alphaRoles.length, 5);
  assert.ok(alphaRoles.indexOf('គ.គ.ស.') < alphaRoles.indexOf('បណ្ណារក្ស'));

  // 4. Custom order respects user sequence and gracefully appends unseen roles
  assert.deepEqual(
    calculateRoleSummaries(testEntries, {
      mode: 'custom',
      customOrder: ['បណ្ណារក្ស', 'នាយកសាលា', 'គ.គ.ស.'],
    }).map((r) => r.role),
    ['បណ្ណារក្ស', 'នាយកសាលា', 'គ.គ.ស.', 'គ្រូបង្រៀន', 'នាយករង']
  );
});

test('computePdfPageSlices honors forcedBreakYs cleanly for manual page positioning', async () => {
  const { computePdfPageSlices } = await import('./exporters');

  // 4 photo rows (each 200px tall, 10px gap) inside a 1000px page height.
  // Normally all 4 fit on 1 page, but user forces a break right before row 3 (y=415).
  const blocks = [
    { top: 0, bottom: 200 },
    { top: 210, bottom: 410 },
    { top: 420, bottom: 620 },
    { top: 630, bottom: 830 },
  ];
  const slices = computePdfPageSlices({
    totalHeightPx: 830,
    maxPageHeightPx: 1000,
    blocks,
    forcedBreakYs: [415],
  });
  assert.equal(slices.length, 2);
  assert.deepEqual(slices[0], { startY: 0, endY: 415 });
  assert.deepEqual(slices[1], { startY: 415, endY: 830 });
});
