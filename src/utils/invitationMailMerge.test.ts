import assert from 'node:assert/strict';
import test from 'node:test';
import type { AttendanceEntry } from '../types/attendance';
import {
  formatRecipientDisplayName,
  getEffectiveInvitationRecipients,
  guessHonorificFromGender,
  mergeAttendeesIntoRecipients,
  parseRecipientRowsMatrix,
  splitRowColumnsFromCsvLine,
} from './invitationMailMerge';

const sampleEntries: AttendanceEntry[] = [
  {
    id: 'e1',
    sessionId: 's1',
    sessionOwnerId: 'o1',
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
    sessionId: 's1',
    sessionOwnerId: 'o1',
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

test('guessHonorificFromGender and formatRecipientDisplayName avoid duplicate prefixes', () => {
  assert.equal(guessHonorificFromGender('ប្រុស'), 'លោក');
  assert.equal(guessHonorificFromGender('ស្រី'), 'លោកស្រី');
  assert.equal(guessHonorificFromGender(''), '');

  assert.equal(formatRecipientDisplayName('លោក', 'សុខ សំណាង'), 'លោក សុខ សំណាង');
  assert.equal(formatRecipientDisplayName('លោក', 'លោក សុខ សំណាង'), 'លោក សុខ សំណាង');
  assert.equal(formatRecipientDisplayName('ឯកឧត្តម', 'ឯកឧត្តម ក.ខ'), 'ឯកឧត្តម ក.ខ');
  assert.equal(formatRecipientDisplayName('', 'ចាន់ ធីតា'), 'ចាន់ ធីតា');
});

test('mergeAttendeesIntoRecipients pulls attendees with gender honorifics and deduplicates names', () => {
  const first = mergeAttendeesIntoRecipients([], sampleEntries);
  assert.equal(first.addedCount, 2);
  assert.equal(first.recipients[0].prefix, 'លោក');
  assert.equal(first.recipients[0].fullName, 'សុខ សំណាង');
  assert.equal(first.recipients[1].prefix, 'លោកស្រី');
  assert.equal(first.recipients[1].fullName, 'ចាន់ ធីតា');

  // Re-pulling ignores duplicates even when prefixed
  const second = mergeAttendeesIntoRecipients(
    [
      {
        id: 'existing',
        prefix: '',
        fullName: 'លោក សុខ សំណាង',
        role: 'នាយកសាលា',
        organization: '',
        addressOrPhone: '',
        selected: true,
      },
    ],
    sampleEntries
  );
  assert.equal(second.addedCount, 1);
  assert.equal(second.recipients.length, 2);
  assert.equal(second.recipients[1].fullName, 'ចាន់ ធីតា');
});

test('parseRecipientRowsMatrix maps Khmer/English headers, handles CSV quotes, and single-column lists', () => {
  const csvLine = splitRowColumnsFromCsvLine('"លោកស្រី","ចាន់, ធីតា","គ្រូបង្រៀន","សាលា ""ក""",098765432');
  assert.deepEqual(csvLine, ['លោកស្រី', 'ចាន់, ធីតា', 'គ្រូបង្រៀន', 'សាលា "ក"', '098765432']);

  const parsedWithHeaders = parseRecipientRowsMatrix([
    ['ងារ / Prefix', 'ឈ្មោះពេញ / Full Name', 'តួនាទី / Role', 'អង្គភាព / Organization', 'ទូរស័ព្ទ / Phone'],
    ['លោក', 'សុខ ដារ៉ា', 'នាយករង', 'វិទ្យាល័យហ៊ុនសែន', '012111222'],
    ['លោកស្រី', 'កែវ សុភា', 'បណ្ណារក្ស', 'បឋមសិក្សា', 'ភ្នំពេញ'],
    ['', '', '', '', ''],
  ]);
  assert.equal(parsedWithHeaders.length, 2);
  assert.equal(parsedWithHeaders[0].prefix, 'លោក');
  assert.equal(parsedWithHeaders[0].fullName, 'សុខ ដារ៉ា');
  assert.equal(parsedWithHeaders[0].organization, 'វិទ្យាល័យហ៊ុនសែន');
  assert.equal(parsedWithHeaders[1].addressOrPhone, 'ភ្នំពេញ');

  const singleCol = parseRecipientRowsMatrix([['សុខ សំណាង'], ['ចាន់ ធីតា']]);
  assert.equal(singleCol.length, 2);
  assert.equal(singleCol[0].fullName, 'សុខ សំណាង');
  assert.equal(singleCol[1].fullName, 'ចាន់ ធីតា');
});

test('getEffectiveInvitationRecipients falls back to manual fields when none selected', () => {
  const fallback = getEffectiveInvitationRecipients({
    institutionHeader: '',
    inviterTitle: '',
    inviteeName: 'លោក ក.ខ',
    inviteeRole: 'ប្រធាន',
    purpose: '',
    agenda: '',
    dateTime: '',
    venueAddress: '',
    datePlace: '',
    signatureFooter: '',
    recipients: [
      {
        id: 'r1',
        prefix: 'លោក',
        fullName: 'មិនជ្រើស',
        role: '',
        organization: '',
        addressOrPhone: '',
        selected: false,
      },
    ],
  });
  assert.equal(fallback.length, 1);
  assert.equal(fallback[0].fullName, 'លោក ក.ខ');
});
