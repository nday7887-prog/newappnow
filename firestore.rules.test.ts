import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Security Rule Invariant & Dirty-Dozen Verification Suite
 * Validates that DRAFT_firestore.rules / firestore.rules enforces every invariant
 * specified in security_spec.md and firebase-blueprint.json.
 */
const rulesPath = fs.existsSync(path.resolve(process.cwd(), 'firestore.rules'))
  ? path.resolve(process.cwd(), 'firestore.rules')
  : path.resolve(process.cwd(), 'DRAFT_firestore.rules');

const rulesContent = fs.readFileSync(rulesPath, 'utf8');
const blueprint = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf8')
);

test('Rules enforce rules_version = 2 and global default-deny safety net', () => {
  assert.match(rulesContent, /rules_version\s*=\s*'2'/);
  assert.match(rulesContent, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
});

test('Rules verify email_verified == true and restrict guest QR check-ins to create-only on public sessions', () => {
  assert.match(rulesContent, /request\.auth\.token\.email_verified\s*==\s*true/);
  assert.match(rulesContent, /incoming\(\)\.submittedBy\s*==\s*'public_qr'/);
  assert.doesNotMatch(rulesContent, /allow\s+(read|list|write)\s*:\s*if\s+isSignedIn\(\)\s*;/);
});

test('Rules enforce path ID hardening and validation helpers on create & update', () => {
  assert.match(rulesContent, /function isValidId\(id\)/);
  assert.match(rulesContent, /isValidSession\(incoming\(\)\)/);
  assert.match(rulesContent, /isValidEntry\(incoming\(\), sessionId\)/);
  assert.match(rulesContent, /isValidPhoto\(incoming\(\), sessionId\)/);
});

test('Rules enforce temporal integrity using request.time and immutable fields', () => {
  assert.match(rulesContent, /incoming\(\)\.createdAt\s*==\s*request\.time/);
  assert.match(rulesContent, /incoming\(\)\.updatedAt\s*==\s*request\.time/);
  assert.match(rulesContent, /incoming\(\)\.ownerId\s*==\s*existing\(\)\.ownerId/);
  assert.match(rulesContent, /incoming\(\)\.createdAt\s*==\s*existing\(\)\.createdAt/);
});

test('Rules enforce PII isolation without get() inside allow list', () => {
  const listBlocks = rulesContent.match(/allow list:[\s\S]*?;/g) || [];
  assert.ok(listBlocks.length >= 3, 'Expected list rules for sessions, entries, and photos');
  for (const block of listBlocks) {
    assert.doesNotMatch(block, /\bget\s*\(/, 'allow list must not call get()');
    assert.doesNotMatch(block, /\bexists\s*\(/, 'allow list must not call exists()');
    assert.match(block, /resource\.data\./, 'allow list must evaluate resource.data');
  }
});

test('Rules enforce strict key checks and blueprint limits synchronously', () => {
  const entryProps = blueprint.entities.AttendanceEntry.properties;
  assert.equal(entryProps.fullName.maxLength, 120);
  assert.equal(entryProps.phone.maxLength, 30);
  assert.match(rulesContent, /data\.fullName\.size\(\)\s*<=\s*120/);
  assert.match(rulesContent, /data\.phone\.size\(\)\s*<=\s*30/);
  assert.match(rulesContent, /affectedKeys\(\)\.hasOnly\(/);
});
