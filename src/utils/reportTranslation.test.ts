import test from 'node:test';
import assert from 'node:assert/strict';
import type { AttendanceEntry, SessionMeta } from '../types/attendance';
import {
  BLUEPRINT_LIMITS,
  buildWordExportHtml,
  getDefaultKhmerDate,
  getReportEnglishRolesMap,
  resolveReportViewData,
  sanitizeSessionMetaForSave,
} from './attendanceLogic';
import { getLocalizedRoleLabel } from './i18n';
import {
  buildCombinedTranslationPrompt,
  buildReportTranslationPayload,
  countTranslatedFields,
  DEFAULT_REPORT_TRANSLATION_PROMPT,
  parseImportedEnglishTranslation,
} from './reportTranslation';

function makeMeta(overrides: Partial<SessionMeta> = {}): SessionMeta {
  return {
    id: 'room_tr_1',
    ownerId: 'u1',
    title: 'បញ្ជីវត្តមានសិក្ខាសាលាឌីជីថល',
    reportTitle: 'សិក្ខាសាលាផ្សព្វផ្សាយប្រព័ន្ធឌីជីថល',
    date: getDefaultKhmerDate(new Date('2026-12-08T00:00:00Z')),
    organizerName: 'សុខ សំណាង',
    organizerRole: 'ប្រធានគម្រោង',
    organizerSignature: '',
    meetingReport: '',
    institutionHeader: 'ក្រសួងអប់រំ យុវជន និងកីឡា',
    reportLocation: 'សាលាគោលដៅកម្រង',
    reportReference: 'លិខិតលេខ ១២៣',
    reportIntro: 'សិក្ខាសាលាបានរៀបចំឡើងដោយជោគជ័យ។',
    reportObjectives: '- ពង្រឹងជំនាញឌីជីថល',
    reportProcess: '❖ ថ្ងៃទី១៖\n1. បើកកម្មវិធី',
    reportStrengths: '- ចូលរួមយ៉ាងសកម្ម',
    reportImprovements: '',
    reportChallenges: '',
    reportSolutions: '',
    reportSuggestions: '',
    reportNextSteps: '',
    reportConclusion: 'សន្និដ្ឋានរួមបានជោគជ័យ។',
    reportLunarDate: '',
    reportSolarDate: '',
    reportApprovalTitle: 'គណៈគ្រប់គ្រងវគ្គ',
    reportApprovalName: 'ចាន់ តារា',
    reportApprovalSignature: '',
    reportReporterLabel: 'អ្នកធ្វើរបាយការណ៍',
    reportEnglishJson: '',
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
    sessionId: 'room_tr_1',
    sessionOwnerId: 'u1',
    submittedBy: 'u1',
    fullName: 'សុខា',
    gender: 'ស្រី',
    role: 'គ្រូបង្រៀនភាសាខ្មែរ',
    phone: '012345678',
    signature: 'data:image/png;base64,AAA',
    createdAtMs: 100,
    updatedAtMs: 100,
  },
];

test('buildReportTranslationPayload extracts non-empty fields and unique roles', () => {
  const meta = makeMeta();
  const payload = buildReportTranslationPayload(meta, sampleEntries);

  assert.equal(payload.reportTitle, 'សិក្ខាសាលាផ្សព្វផ្សាយប្រព័ន្ធឌីជីថល');
  assert.equal(payload.reportIntro, 'សិក្ខាសាលាបានរៀបចំឡើងដោយជោគជ័យ។');
  assert.equal(payload.reportChallenges, undefined);
  assert.deepEqual(payload.roles, {
    'គ្រូបង្រៀនភាសាខ្មែរ': 'គ្រូបង្រៀនភាសាខ្មែរ',
    'ប្រធានគម្រោង': 'ប្រធានគម្រោង',
  });

  const prompt = buildCombinedTranslationPrompt(
    DEFAULT_REPORT_TRANSLATION_PROMPT,
    meta,
    sampleEntries
  );
  assert.match(prompt, /JSON Data to Translate:/);
  assert.match(prompt, /គ្រូបង្រៀនភាសាខ្មែរ/);
});

test('parseImportedEnglishTranslation extracts fenced JSON, ignores prose, and rejects invalid payloads', () => {
  const aiResponse = `Here is your formal English translation:

\`\`\`json
{
  "title": "Digital Workshop Attendance List",
  "reportTitle": "Digital Platform Dissemination Workshop",
  "reportIntro": "The workshop was organized successfully.",
  "reportConclusion": "Overall conclusion was successful.",
  "roles": {
    "គ្រូបង្រៀនភាសាខ្មែរ": "Khmer Language Teacher",
    "ប្រធានគម្រោង": "Project Lead"
  }
}
\`\`\`

Hope this helps!`;

  const parsed = parseImportedEnglishTranslation(aiResponse);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.fieldCount, 6);
    assert.equal(parsed.data.reportTitle, 'Digital Platform Dissemination Workshop');
    assert.equal(countTranslatedFields(parsed.serialized), 5); // 4 string keys + 1 roles object
  }

  assert.equal(parseImportedEnglishTranslation('not valid json').ok, false);
  assert.equal(parseImportedEnglishTranslation('{"unknownKey":"abc"}').ok, false);
});

test('resolveReportViewData and Word export apply reportEnglishJson in EN mode while preserving KM original', () => {
  const parsed = parseImportedEnglishTranslation(
    JSON.stringify({
      title: 'Digital Workshop Attendance List',
      reportTitle: 'Digital Platform Dissemination Workshop',
      reportIntro: 'The workshop was successfully conducted.',
      reportApprovalName: 'Chan Dara',
      organizerName: 'Sok Samnang',
      roles: {
        'គ្រូបង្រៀនភាសាខ្មែរ': 'Khmer Language Teacher',
        'ប្រធានគម្រោង': 'Project Lead',
      },
    })
  );
  assert.equal(parsed.ok, true);
  const meta = makeMeta({ reportEnglishJson: parsed.ok ? parsed.serialized : '' });

  // Khmer mode stays 100% original Khmer
  const kmResolved = resolveReportViewData(meta, 'km');
  assert.equal(kmResolved.title, 'សិក្ខាសាលាផ្សព្វផ្សាយប្រព័ន្ធឌីជីថល');
  assert.equal(kmResolved.reportIntro, 'សិក្ខាសាលាបានរៀបចំឡើងដោយជោគជ័យ។');

  // English mode renders imported formal English translations + custom roles
  const enResolved = resolveReportViewData(meta, 'en');
  assert.equal(enResolved.attendanceTitle, 'Digital Workshop Attendance List');
  assert.equal(enResolved.title, 'Digital Platform Dissemination Workshop');
  assert.equal(enResolved.reportIntro, 'The workshop was successfully conducted.');
  assert.equal(enResolved.organizerRole, 'Project Lead');

  const rolesMap = getReportEnglishRolesMap(meta);
  assert.equal(
    getLocalizedRoleLabel('គ្រូបង្រៀនភាសាខ្មែរ', 'en', rolesMap),
    'Khmer Language Teacher'
  );

  const enWord = buildWordExportHtml({
    meta,
    entries: sampleEntries,
    photos: [],
    language: 'en',
  });
  assert.match(enWord, /Digital Platform Dissemination Workshop/);
  assert.match(enWord, /Khmer Language Teacher/);
  assert.match(enWord, /The workshop was successfully conducted\./);
});

test('sanitizeSessionMetaForSave clamps reportEnglishJson to BLUEPRINT_LIMITS.ENGLISH_JSON_MAX', () => {
  const sanitized = sanitizeSessionMetaForSave(
    makeMeta({ reportEnglishJson: 'a'.repeat(BLUEPRINT_LIMITS.ENGLISH_JSON_MAX + 500) })
  );
  assert.equal((sanitized.reportEnglishJson || '').length, BLUEPRINT_LIMITS.ENGLISH_JSON_MAX);
});
