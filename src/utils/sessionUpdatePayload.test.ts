import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { SessionMeta } from '../types/attendance';
import { BLUEPRINT_LIMITS, sanitizeSessionMetaForSave } from './attendanceLogic';

const blueprint = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf8')
);
const rulesContent = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
const serviceContent = fs.readFileSync(
  path.resolve(process.cwd(), 'src/services/attendanceService.ts'),
  'utf8'
);

function makeBaseMeta(overrides: Partial<SessionMeta> = {}): SessionMeta {
  return {
    id: 'room_mydru82d_lesuv',
    ownerId: 'uhE7k7GJmiMUdTV1Kn3dHEMajNF3',
    title: 'បញ្ជីវត្តមានអ្នកចូលរួមកិច្ចប្រជុំ',
    reportTitle: '',
    date: 'ថ្ងៃទី2 ខែមករា ឆ្នាំ2027',
    organizerName: '',
    organizerRole: '',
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
    reportEnglishJson: '',
    isPublicCheckIn: true,
    allowParticipantViewList: true,
    checkInOpenAtMs: 0,
    checkInCloseAtMs: 0,
    viewListOpenAtMs: 0,
    viewListCloseAtMs: 0,
    isDeleted: false,
    createdAtMs: Date.now(),
    updatedAtMs: Date.now(),
    ...overrides,
  };
}

test('sanitized title, date, and report edits satisfy blueprint limits on 37-field scheduled rooms', () => {
  const edited = sanitizeSessionMetaForSave(
    makeBaseMeta({
      title: 'បញ្ជីវត្តមានអ្នកចូលរួមកិច្ច',
      date: 'ថ្ងៃទី2 ខែមករា ឆ្នាំ2027',
      reportIntro: 'ក'.repeat(BLUEPRINT_LIMITS.SECTION_MAX + 500),
      reportProcess: 'ខ'.repeat(BLUEPRINT_LIMITS.PROCESS_MAX + 500),
      checkInOpenAtMs: 0,
      checkInCloseAtMs: 1798855952999.7,
      viewListOpenAtMs: -10,
      viewListCloseAtMs: 9999999999999,
    })
  );

  assert.ok(edited.title.length >= 1 && edited.title.length <= BLUEPRINT_LIMITS.TITLE_MAX);
  assert.ok(edited.date.length <= BLUEPRINT_LIMITS.DATE_MAX);
  assert.equal(edited.reportIntro.length, BLUEPRINT_LIMITS.SECTION_MAX);
  assert.equal(edited.reportProcess.length, BLUEPRINT_LIMITS.PROCESS_MAX);
  assert.equal(edited.checkInOpenAtMs, 0);
  assert.equal(edited.checkInCloseAtMs, 1798855952999);
  assert.equal(edited.viewListOpenAtMs, 0);
  assert.equal(edited.viewListCloseAtMs, 4102444800000);
});

test('sanitized blank title falls back safely to non-empty Khmer title for legacy 33-field rooms', () => {
  const legacy = sanitizeSessionMetaForSave(
    makeBaseMeta({
      id: 'room_mxfjltt8_tcb9y',
      title: '   ',
      checkInOpenAtMs: undefined,
      checkInCloseAtMs: undefined,
      viewListOpenAtMs: undefined,
      viewListCloseAtMs: undefined,
    })
  );

  assert.ok(legacy.title.length >= 1 && legacy.title.length <= BLUEPRINT_LIMITS.TITLE_MAX);
  assert.equal(legacy.checkInOpenAtMs, 0);
  assert.equal(legacy.checkInCloseAtMs, 0);
  assert.equal(legacy.viewListOpenAtMs, 0);
  assert.equal(legacy.viewListCloseAtMs, 0);
});

test('UPDATABLE_SESSION_KEYS, firestore.rules, and firebase-blueprint.json stay synchronized', () => {
  const updatableMatch = serviceContent.match(
    /const UPDATABLE_SESSION_KEYS = new Set<keyof SessionMeta>\(\[([\s\S]*?)\]\)/
  );
  assert.ok(updatableMatch, 'Expected UPDATABLE_SESSION_KEYS in attendanceService.ts');
  const updatableKeys = [...updatableMatch[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);

  const updateBlocks = rulesContent.match(/(?:affectedKeys\(\)|changed)\.hasOnly\(\[([\s\S]*?)\]\)/g) || [];
  const sessionUpdateBlock = updateBlocks.find((b) => b.includes('reportEnglishJson'));
  assert.ok(sessionUpdateBlock, 'Expected sessions affectedKeys allowlist in firestore.rules');
  const allowUpdateKeys = [...sessionUpdateBlock.matchAll(/'([^']+)'/g)].map((m) => m[1]);

  const isValidMatch = rulesContent.match(
    /function isValidSession\(data\) \{[\s\S]*?hasOnly\(\[([\s\S]*?)\]\)/
  );
  assert.ok(isValidMatch, 'Expected isValidSession hasOnly list in firestore.rules');
  const isValidKeys = [...isValidMatch[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);

  const blueprintKeys = Object.keys(blueprint.entities.AttendanceSession.properties);

  assert.deepEqual(
    [...updatableKeys, 'updatedAt'].sort(),
    [...allowUpdateKeys].sort(),
    'UPDATABLE_SESSION_KEYS + updatedAt must match sessions allow update affectedKeys'
  );
  assert.deepEqual(
    [...isValidKeys].sort(),
    [...blueprintKeys].sort(),
    'isValidSession keys must match firebase-blueprint.json AttendanceSession properties'
  );
  assert.match(rulesContent, /allow update:\s*if\s+resource\s*!=\s*null/);
  assert.match(rulesContent, /(val|data\[field\])\s+is\s+number/);
  assert.match(rulesContent, /isValidSessionUpdate\(incoming\(\),\s*existing\(\)\)/);
});
