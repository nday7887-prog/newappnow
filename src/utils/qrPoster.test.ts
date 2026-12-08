import test from 'node:test';
import assert from 'node:assert/strict';
import { buildQrPosterFileName, wrapPosterText } from './qrPoster';

test('wrapPosterText wraps long Khmer and English meeting topics cleanly within maxWidth and maxLines', () => {
  const lines = wrapPosterText(
    'សិក្ខាសាលាបណ្ដុះបណ្ដាលស្ដីពីការប្រើប្រាស់ប្រព័ន្ធចុះវត្តមានឌីជីថល និងរបាយការណ៍ផ្លូវការ',
    24,
    (candidate) => candidate.length,
    3
  );
  assert.ok(lines.length >= 2 && lines.length <= 3);
  lines.forEach((line) => {
    assert.ok(line.length <= 24);
  });

  const singleWord = wrapPosterText(
    'SuperLongUnbrokenIdentifierStringForWrappingTest',
    16,
    (candidate) => candidate.length,
    3
  );
  assert.equal(singleWord.length, 3);
  assert.equal(singleWord[0]?.length, 16);
});

test('buildQrPosterFileName embeds sanitized meeting topic and room name', () => {
  const kmName = buildQrPosterFileName({
    topic: 'កិច្ចប្រជុំបូកសរុបលទ្ធផលប្រចាំខែ',
    roomName: 'សាលប្រជុំធំ A',
    sessionId: 'room_123',
    language: 'km',
  });
  assert.match(kmName, /^QR_កិច្ចប្រជុំបូកសរុបលទ្ធផលប្រចាំខែ_សាលប្រជុំធំ A_\d{4}-\d{2}-\d{2}\.png$/);

  const enName = buildQrPosterFileName({
    topic: 'STEM Workshop: Grade 6/2026',
    roomName: 'Room 102',
    sessionId: 'room_abc',
    language: 'en',
  });
  assert.match(enName, /^QR_STEM Workshop Grade 6 2026_Room 102_\d{4}-\d{2}-\d{2}\.png$/);

  const fallbackName = buildQrPosterFileName({
    topic: '   ',
    roomName: '',
    sessionId: 'room_xyz',
    language: 'km',
  });
  assert.match(fallbackName, /^QR_ចុះវត្តមាន_room_xyz_\d{4}-\d{2}-\d{2}\.png$/);
});
