import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCountAudioClipKeys,
  getAdminCountAnnouncementConfig,
  getCountAudioClipUrl,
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

test('getAdminCountAnnouncementConfig and buildCountAudioClipKeys build accurate Khmer and English counts', () => {
  assert.equal(getAdminCountAnnouncementConfig(18, 'km').text, 'បានចុះឈ្មោះចំនួន 18 នាក់');
  assert.equal(getAdminCountAnnouncementConfig(1, 'en').text, 'Total registered 1 participant');
  assert.equal(getAdminCountAnnouncementConfig(18, 'en').text, 'Total registered 18 participants');

  assert.deepEqual(buildCountAudioClipKeys(0, 'km'), ['km_prefix', 'km_0', 'km_suffix']);
  assert.deepEqual(buildCountAudioClipKeys(10, 'km'), ['km_prefix', 'km_10', 'km_suffix']);
  assert.deepEqual(buildCountAudioClipKeys(18, 'km'), ['km_prefix', 'km_10', 'km_8', 'km_suffix']);
  assert.deepEqual(buildCountAudioClipKeys(25, 'km'), ['km_prefix', 'km_20', 'km_5', 'km_suffix']);
  assert.deepEqual(buildCountAudioClipKeys(124, 'km'), [
    'km_prefix',
    'km_1',
    'km_100',
    'km_20',
    'km_4',
    'km_suffix',
  ]);
  assert.deepEqual(buildCountAudioClipKeys(1, 'en'), ['en_prefix', 'en_1', 'en_suffix_one']);
  assert.deepEqual(buildCountAudioClipKeys(18, 'en'), ['en_prefix', 'en_18', 'en_suffix_many']);
  assert.deepEqual(buildCountAudioClipKeys(42, 'en'), [
    'en_prefix',
    'en_40',
    'en_2',
    'en_suffix_many',
  ]);
  assert.equal(getCountAudioClipUrl('km_prefix'), './audio/count/km_prefix.mp3');
  assert.equal(getCountAudioClipUrl('km_full_18'), './audio/count/km_full_18.mp3');
});

test('getFullCountAudioClipKey selects whole-sentence clips within pre-generated bounds', async () => {
  const { getFullCountAudioClipKey } = await import('./speechFeedback');
  assert.equal(getFullCountAudioClipKey(0, 'km'), 'km_full_0');
  assert.equal(getFullCountAudioClipKey(1, 'km'), 'km_full_1');
  assert.equal(getFullCountAudioClipKey(100, 'km'), 'km_full_100');
  assert.equal(getFullCountAudioClipKey(101, 'km'), null);
  assert.equal(getFullCountAudioClipKey(-1, 'km'), null);
  assert.equal(getFullCountAudioClipKey(0, 'en'), 'en_full_0');
  assert.equal(getFullCountAudioClipKey(60, 'en'), 'en_full_60');
  assert.equal(getFullCountAudioClipKey(61, 'en'), null);
});
