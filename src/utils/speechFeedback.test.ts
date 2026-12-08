import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getVoiceAnnouncementConfig,
  getVoiceClipUrl,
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
