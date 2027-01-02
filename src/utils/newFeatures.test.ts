import test from 'node:test';
import assert from 'node:assert/strict';
import type { AttendanceEntry, SessionMeta } from '../types/attendance';
import {
  formatReportRefNumber,
  getDefaultReportNumberingConfig,
  hasConcreteReportReference,
  issueNextReportNumber,
} from './reportNumbering';
import { buildFacebookCaptions, buildSocialImageFileName } from './socialPostKit';
import { formatCompositionSummaryText } from './reportTemplates';
import { clearSignaturePreset, loadSavedSignatures, saveSignaturePreset } from './savedSignatures';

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

test('savedSignatures helpers work safely without window.localStorage in Node', () => {
  const empty = loadSavedSignatures('u1');
  assert.equal(empty.approver, null);
  assert.equal(empty.reporter, null);

  const saved = saveSignaturePreset('u1', 'approver', {
    name: 'លី វិសាល',
    role: 'ប្រធានអង្គភាព',
    signature: 'data:image/png;base64,sig',
  });
  assert.equal(saved.approver?.name, 'លី វិសាល');
  const cleared = clearSignaturePreset('u1', 'approver');
  assert.equal(cleared.approver, null);
});
