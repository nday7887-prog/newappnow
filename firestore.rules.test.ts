import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Security Rule Invariant & Dirty-Dozen Verification Suite
 * Validates that DRAFT_firestore.rules / firestore.rules enforces every invariant
 * specified in security_spec.md and firebase-blueprint.json.
 */
const draftPath = path.resolve(process.cwd(), 'DRAFT_firestore.rules');
const prodPath = path.resolve(process.cwd(), 'firestore.rules');
const rulesPath = fs.existsSync(draftPath) ? draftPath : prodPath;

const rulesContent = fs.readFileSync(rulesPath, 'utf8');
const blueprint = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf8')
);

test('Rules enforce rules_version = 2 and global default-deny safety net', () => {
  assert.match(rulesContent, /rules_version\s*=\s*'2'/);
  assert.match(rulesContent, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
});

test('Rules verify email_verified == true and restrict guest QR check-ins to create-only on entries', () => {
  assert.match(rulesContent, /request\.auth\.token\.email_verified\s*==\s*true/);
  assert.match(rulesContent, /incoming\(\)\.submittedBy\s*==\s*'public_qr'/);
  assert.doesNotMatch(rulesContent, /allow\s+(read|list|write)\s*:\s*if\s+isSignedIn\(\)\s*;/);
});

test('Rules enforce path ID hardening and validation helpers on create & update', () => {
  assert.match(rulesContent, /function isValidId\(id\)/);
  assert.match(rulesContent, /isValidSession\(incoming\(\)\)/);
  assert.match(rulesContent, /isValidEntry\(incoming\(\), sessionId\)/);
  assert.match(rulesContent, /isValidPublicEntry\(incoming\(\), sessionId\)/);
  assert.match(rulesContent, /isValidPhoto\(incoming\(\), sessionId\)/);
});

test('Rules enforce temporal integrity using request.time and immutable fields', () => {
  assert.match(rulesContent, /incoming\(\)\.createdAt\s*==\s*request\.time/);
  assert.match(rulesContent, /incoming\(\)\.updatedAt\s*==\s*request\.time/);
  assert.match(rulesContent, /incoming\(\)\.ownerId\s*==\s*existing\(\)\.ownerId/);
  assert.match(rulesContent, /incoming\(\)\.createdAt\s*==\s*existing\(\)\.createdAt/);
});

test('Rules enforce phone PII isolation without get() inside allow list and bound optional public signature', () => {
  const listBlocks = rulesContent.match(/allow list:[\s\S]*?;/g) || [];
  assert.ok(listBlocks.length >= 4, 'Expected list rules for sessions, entries, publicEntries, and photos');
  for (const block of listBlocks) {
    assert.doesNotMatch(block, /\bget\s*\(/, 'allow list must not call get()');
    assert.doesNotMatch(block, /\bexists\s*\(/, 'allow list must not call exists()');
    assert.match(block, /resource\.data\./, 'allow list must evaluate resource.data');
  }
  const publicProps = blueprint.entities.PublicAttendanceEntry.properties;
  assert.equal(Object.keys(publicProps).includes('phone'), false);
  assert.equal(publicProps.signature.maxLength, 150000);
  assert.match(rulesContent, /isOptionalString\(data,\s*'signature',\s*150000\)/);
});

test('Rules enforce strict key checks and blueprint limits synchronously', () => {
  const entryProps = blueprint.entities.AttendanceEntry.properties;
  assert.equal(entryProps.fullName.maxLength, 120);
  assert.equal(entryProps.phone.maxLength, 30);
  assert.match(rulesContent, /data\.fullName\.size\(\)\s*<=\s*120/);
  assert.match(rulesContent, /data\.phone\.size\(\)\s*<=\s*30/);
  assert.match(rulesContent, /affectedKeys\(\)\.hasOnly\(/);

  const sessionProps = blueprint.entities.AttendanceSession.properties;
  assert.equal(sessionProps.allowParticipantViewList.type, 'boolean');
  assert.match(rulesContent, /isOptionalBool\(data,\s*'allowParticipantViewList'\)/);
  assert.match(rulesContent, /allowParticipantViewList\s*==\s*true/);
});

test('Rules enforce approved-admin RBAC isolation with read-only Super Admin oversight', () => {
  assert.match(rulesContent, /function\s+isSuperAdmin\s*\(/);
  assert.match(rulesContent, /function\s+isApprovedAdmin\s*\(/);
  assert.match(rulesContent, /match\s+\/adminRequests\/\{requesterUid\}/);
  assert.match(rulesContent, /match\s+\/admins\/\{adminId\}/);
  assert.match(rulesContent, /isOptionalString\(data,\s*'reportEnglishJson',\s*25000\)/);
  assert.match(rulesContent, /existing\(\)\.ownerId\s*==\s*request\.auth\.uid/);
  assert.match(rulesContent, /resource\.data\.ownerId\s*==\s*request\.auth\.uid/);
  assert.match(rulesContent, /existing\(\)\.sessionOwnerId\s*==\s*request\.auth\.uid/);

  const sessionsMatch = rulesContent.match(/match \/sessions\/\{sessionId\}\s*\{[\s\S]*$/);
  assert.ok(sessionsMatch, 'Expected sessions match block');
  const sessionsBlock = sessionsMatch[0];

  // Super Admin IS permitted on get/list inside sessions, entries, publicEntries, photos
  const superAdminRefs = sessionsBlock.match(/isSuperAdmin\s*\(\)/g) || [];
  assert.equal(superAdminRefs.length, 8, 'Expected exactly 8 read-only isSuperAdmin() checks (get+list across 4 collections)');

  // Ensure NO create, update, or delete block inside sessions allows isSuperAdmin()
  const writeBlocks = sessionsBlock.match(/allow\s+(create|update|delete):[\s\S]*?;/g) || [];
  assert.ok(writeBlocks.length >= 12, 'Expected write rules for sessions, entries, publicEntries, photos');
  for (const block of writeBlocks) {
    assert.doesNotMatch(block, /isSuperAdmin\s*\(/, 'Write operations must remain strictly owner-isolated');
  }
});

test('Rules validate optional schedule timestamps and enforce guest check-in time window', () => {
  const sessionProps = blueprint.entities.AttendanceSession.properties;
  for (const field of [
    'checkInOpenAtMs',
    'checkInCloseAtMs',
    'viewListOpenAtMs',
    'viewListCloseAtMs',
  ]) {
    assert.equal(sessionProps[field].type, 'number', `Expected ${field} in blueprint`);
    assert.match(rulesContent, new RegExp(`isOptionalEpochMs\\(data,\\s*'${field}'\\)`));
  }
  assert.match(rulesContent, /function\s+isWithinCheckInSchedule\s*\(/);
  assert.match(rulesContent, /request\.time\.toMillis\(\)\s*>=\s*sessionData\.checkInOpenAtMs/);
  assert.match(rulesContent, /request\.time\.toMillis\(\)\s*<=\s*sessionData\.checkInCloseAtMs/);
});

test('Rules enforce owner-isolated multi-person savedSignatures library synced with blueprint', () => {
  const sigProps = blueprint.entities.SavedSignature.properties;
  assert.equal(sigProps.name.maxLength, 120);
  assert.equal(sigProps.role.maxLength, 120);
  assert.equal(sigProps.signature.maxLength, 150000);
  assert.deepEqual(sigProps.slot.enum, ['approver', 'reporter']);

  const savedSigMatch = rulesContent.match(
    /match \/savedSignatures\/\{signatureId\}\s*\{[\s\S]*?\n    \}/
  );
  assert.ok(savedSigMatch, 'Expected savedSignatures match block');
  const block = savedSigMatch[0];
  assert.match(block, /isApprovedAdmin\(\)/);
  assert.match(block, /existing\(\)\.ownerId\s*==\s*request\.auth\.uid/);
  assert.match(block, /incoming\(\)\.slot\s*==\s*existing\(\)\.slot/);
  assert.match(block, /incoming\(\)\.ownerId\s*==\s*existing\(\)\.ownerId/);
  assert.match(block, /incoming\(\)\.createdAt\s*==\s*existing\(\)\.createdAt/);
  assert.match(block, /incoming\(\)\.updatedAt\s*==\s*request\.time/);
  assert.match(block, /isValidSavedSignature\(incoming\(\)\)/);
  assert.match(block, /isValidSavedSignatureUpdate\(incoming\(\),\s*existing\(\)\)/);
  assert.doesNotMatch(block, /isSuperAdmin\s*\(/);
  const listMatch = block.match(/allow list:[\s\S]*?;/);
  assert.ok(listMatch, 'Expected allow list in savedSignatures');
  assert.doesNotMatch(listMatch[0], /\b(get|exists)\s*\(/);
});

