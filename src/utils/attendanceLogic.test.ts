import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BLUEPRINT_LIMITS,
  buildParticipantShareUrl,
  buildWordExportHtml,
  calculateAttendanceStats,
  calculateRoleSummaries,
  filterAttendanceEntries,
  generateSessionId,
  getDefaultKhmerDate,
  isValidBlueprintId,
  sanitizeSessionMetaForSave,
  validateAttendanceInput,
} from './attendanceLogic';
import type { AttendanceEntry, SessionMeta } from '../types/attendance';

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

test('buildParticipantShareUrl encodes session and mode=participant cleanly', () => {
  const urlStr = buildParticipantShareUrl('https://example.com/?foo=1', {
    sessionId: 'room_test_1',
    title: 'កិច្ចប្រជុំប្រចាំខែ',
    date: 'ថ្ងៃទី៣ ខែធ្នូ ឆ្នាំ២០២៦',
  });
  const parsed = new URL(urlStr);
  assert.equal(parsed.searchParams.get('session'), 'room_test_1');
  assert.equal(parsed.searchParams.get('mode'), 'participant');
  assert.equal(parsed.searchParams.get('title'), 'កិច្ចប្រជុំប្រចាំខែ');
});

test('sanitizeSessionMetaForSave clamps oversized strings to blueprint limits', () => {
  const rawMeta: SessionMeta = {
    id: 'room_1',
    ownerId: 'u1',
    title: 'ត'.repeat(300),
    date: '2026',
    organizerName: 'ឈ'.repeat(200),
    organizerRole: 'រ',
    organizerSignature: '',
    meetingReport: 'ម'.repeat(6000),
    isPublicCheckIn: true,
    createdAtMs: 100,
    updatedAtMs: 200,
  };
  const sanitized = sanitizeSessionMetaForSave(rawMeta);
  assert.equal(sanitized.title.length, BLUEPRINT_LIMITS.TITLE_MAX);
  assert.equal(sanitized.organizerName.length, BLUEPRINT_LIMITS.NAME_MAX);
  assert.equal(sanitized.meetingReport.length, BLUEPRINT_LIMITS.REPORT_MAX);
});

test('buildWordExportHtml includes Cambodian official header, role summary with female counts, and escapes XSS', () => {
  const html = buildWordExportHtml({
    meta: {
      id: 'room_1',
      ownerId: 'u1',
      title: 'កិច្ចប្រជុំ <script>alert(1)</script>',
      date: getDefaultKhmerDate(new Date('2026-12-03T00:00:00Z')),
      organizerName: 'សុខា',
      organizerRole: 'លេខាធិការ',
      organizerSignature: '',
      meetingReport: 'របាយការណ៍សង្ខេប',
      isPublicCheckIn: true,
      createdAtMs: 100,
      updatedAtMs: 200,
    },
    entries: sampleEntries,
    photos: [],
  });
  assert.match(html, /ព្រះរាជាណាចក្រកម្ពុជា/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /សរុបអ្នកចូលរួម៖ 4 នាក់/);
  assert.match(html, /សរុបតាមតួនាទី និងមុខរបរ/);
  assert.match(html, /គ្រូបង្រៀន/);
  assert.match(html, /2 នាក់/);
});
