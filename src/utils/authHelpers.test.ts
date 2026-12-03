import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyGoogleAuthError } from './authHelpers';

test('classifyGoogleAuthError identifies unauthorized-domain with exact hostname', () => {
  const result = classifyGoogleAuthError(
    { code: 'auth/unauthorized-domain', message: 'Firebase: Error (auth/unauthorized-domain).' },
    'myuser.github.io',
    false
  );
  assert.equal(result.kind, 'unauthorized_domain');
  assert.equal(result.unauthorizedDomain, 'myuser.github.io');
  assert.equal(result.shouldFallbackToRedirect, false);
  assert.match(result.userMessage, /myuser\.github\.io/);
});

test('classifyGoogleAuthError triggers redirect fallback only outside iframes on popup-blocked', () => {
  const outsideIframe = classifyGoogleAuthError(
    { code: 'auth/popup-blocked', message: 'Popup blocked' },
    'example.com',
    false
  );
  assert.equal(outsideIframe.kind, 'popup_blocked');
  assert.equal(outsideIframe.shouldFallbackToRedirect, true);

  const insideIframe = classifyGoogleAuthError(
    { code: 'auth/popup-blocked', message: 'Popup blocked' },
    'example.com',
    true
  );
  assert.equal(insideIframe.kind, 'popup_blocked');
  assert.equal(insideIframe.shouldFallbackToRedirect, false);
});

test('classifyGoogleAuthError handles cancelled popup and assertion errors safely', () => {
  const cancelled = classifyGoogleAuthError(
    { code: 'auth/popup-closed-by-user' },
    'example.com',
    false
  );
  assert.equal(cancelled.kind, 'cancelled');

  const assertion = classifyGoogleAuthError(
    new Error('INTERNAL ASSERTION FAILED: Pending promise was never set'),
    'example.com',
    true
  );
  assert.equal(assertion.kind, 'popup_blocked');
  assert.equal(assertion.shouldFallbackToRedirect, false);
});
