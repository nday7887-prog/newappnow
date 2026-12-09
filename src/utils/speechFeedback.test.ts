import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getEmbeddedVoiceBase64,
  getVoiceAnnouncementConfig,
  getVoiceClipUrl,
  resolveEffectiveVoiceEnabled,
  selectPreferredVoice,
} from './speechFeedback';

test('getVoiceAnnouncementConfig returns accurate Khmer and English phrases', () => {
  const kmConfig = getVoiceAnnouncementConfig('km');
  assert.equal(kmConfig.text, 'បានចុះឈ្មោះដោយជោគជ័យ');
  assert.equal(kmConfig.langTag, 'km-KH');

  const enConfig = getVoiceAnnouncementConfig('en');
  assert.equal(enConfig.text, 'Checked in successfully');
  assert.equal(enConfig.langTag, 'en-US');
});

test('getVoiceClipUrl resolves relative audio asset paths for Khmer and English', () => {
  assert.equal(getVoiceClipUrl('km'), './audio/checkin-km.mp3');
  assert.equal(getVoiceClipUrl('en'), './audio/checkin-en.mp3');
});

test('getEmbeddedVoiceBase64 provides non-empty MP3 buffers for Khmer and English', () => {
  const kmBytes = Buffer.from(getEmbeddedVoiceBase64('km'), 'base64');
  const enBytes = Buffer.from(getEmbeddedVoiceBase64('en'), 'base64');
  assert.ok(kmBytes.byteLength > 10000);
  assert.ok(enBytes.byteLength > 10000);
});

test('selectPreferredVoice picks exact or language-prefix voice accurately', () => {
  const voices = [
    { lang: 'fr-FR', name: 'French' },
    { lang: 'en-GB', name: 'British English' },
    { lang: 'en-US', name: 'US English' },
    { lang: 'km-KH', name: 'Khmer Cambodia' },
  ];

  assert.equal(selectPreferredVoice(voices, 'km')?.name, 'Khmer Cambodia');
  assert.equal(selectPreferredVoice(voices, 'en')?.name, 'US English');
  assert.equal(
    selectPreferredVoice([{ lang: 'km', name: 'Khmer Generic' }], 'km')?.name,
    'Khmer Generic'
  );
  assert.equal(
    selectPreferredVoice([{ lang: 'km_KH', name: 'Android Khmer' }], 'km')?.name,
    'Android Khmer'
  );
  assert.equal(selectPreferredVoice([{ lang: 'ja-JP', name: 'Japanese' }], 'km'), null);
});

test('resolveEffectiveVoiceEnabled locks voice ON for registrants and prevents turning off', () => {
  assert.equal(
    resolveEffectiveVoiceEnabled({
      allowVoiceFeedback: true,
      lockVoiceOn: true,
      preferredEnabled: false,
    }),
    true
  );
  assert.equal(
    resolveEffectiveVoiceEnabled({
      allowVoiceFeedback: true,
      lockVoiceOn: false,
      preferredEnabled: false,
    }),
    false
  );
  assert.equal(
    resolveEffectiveVoiceEnabled({
      allowVoiceFeedback: false,
      lockVoiceOn: true,
      preferredEnabled: true,
    }),
    false
  );
});
