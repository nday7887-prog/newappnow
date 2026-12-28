import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeLunarDateFromSolarText,
  extractSolarIsoDate,
  formatKhmerLunarDate,
  formatOfficialSolarDate,
  parseSolarDateInput,
} from './khmerLunarDate';

test('formatKhmerLunarDate formats official Cambodian Chhankitek lunar date', () => {
  const dec28 = formatKhmerLunarDate(2026, 12, 28);
  assert.equal(dec28, 'ថ្ងៃចន្ទ ៤រោច ខែមិគសិរ ឆ្នាំមមី អដ្ឋស័ក ព.ស.២៥៧០');
  assert.ok(dec28.includes('ព.ស.'));
});

test('formatKhmerLunarDate handles Khmer New Year and Visakha Bochea transitions accurately', () => {
  const beforeNewYear = formatKhmerLunarDate(2026, 4, 1);
  const afterNewYear = formatKhmerLunarDate(2026, 4, 20);
  const afterVisakha = formatKhmerLunarDate(2026, 5, 3);
  assert.ok(beforeNewYear.includes('ឆ្នាំម្សាញ់'));
  assert.ok(beforeNewYear.includes('ព.ស.២៥៦៩'));
  assert.ok(afterNewYear.includes('ឆ្នាំមមី'));
  assert.ok(afterNewYear.includes('ព.ស.២៥៦៩'));
  assert.ok(afterVisakha.includes('ឆ្នាំមមី'));
  assert.ok(afterVisakha.includes('ព.ស.២៥៧០'));
});

test('parseSolarDateInput supports ISO, Khmer, English, and slash formats with prefixes', () => {
  assert.deepEqual(parseSolarDateInput('2026-12-28'), {
    year: 2026,
    month: 12,
    day: 28,
    prefix: '',
  });
  assert.deepEqual(parseSolarDateInput('ភ្នំពេញ, ត្រូវនឹងថ្ងៃទី២៨ ខែធ្នូ ឆ្នាំ២០២៦'), {
    year: 2026,
    month: 12,
    day: 28,
    prefix: 'ភ្នំពេញ',
  });
  assert.deepEqual(parseSolarDateInput('Phnom Penh, December 28, 2026'), {
    year: 2026,
    month: 12,
    day: 28,
    prefix: 'Phnom Penh',
  });
  assert.deepEqual(parseSolarDateInput('December 28, 2026'), {
    year: 2026,
    month: 12,
    day: 28,
    prefix: '',
  });
  assert.deepEqual(parseSolarDateInput('28/12/2026'), {
    year: 2026,
    month: 12,
    day: 28,
    prefix: '',
  });
  assert.equal(parseSolarDateInput('not a date'), null);
  assert.equal(parseSolarDateInput('2026-02-31'), null);
});

test('formatOfficialSolarDate preserves location prefix and computeLunarDateFromSolarText works end-to-end', () => {
  const kmSolar = formatOfficialSolarDate(2026, 12, 28, {
    language: 'km',
    existingSolarText: 'ភ្នំពេញ, ត្រូវនឹងថ្ងៃទី១ ខែមករា ឆ្នាំ២០២៦',
  });
  assert.equal(kmSolar, 'ភ្នំពេញ, ត្រូវនឹងថ្ងៃទី២៨ ខែធ្នូ ឆ្នាំ២០២៦');

  const enSolar = formatOfficialSolarDate(2026, 12, 28, {
    language: 'en',
    existingSolarText: 'Siem Reap, January 1, 2026',
  });
  assert.equal(enSolar, 'Siem Reap, December 28, 2026');

  assert.equal(extractSolarIsoDate(kmSolar), '2026-12-28');
  assert.equal(
    computeLunarDateFromSolarText(kmSolar),
    'ថ្ងៃចន្ទ ៤រោច ខែមិគសិរ ឆ្នាំមមី អដ្ឋស័ក ព.ស.២៥៧០'
  );
  assert.equal(computeLunarDateFromSolarText(''), '');
});
