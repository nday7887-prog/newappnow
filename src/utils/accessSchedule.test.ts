import test from 'node:test';
import assert from 'node:assert/strict';
import {
  dateTimeLocalInputToMs,
  evaluateAccessSchedule,
  formatCountdownParts,
  formatScheduleDateTime,
  msToDateTimeLocalInput,
  validateScheduleWindow,
} from './accessSchedule';

test('evaluateAccessSchedule handles no schedule when enabled or manually closed', () => {
  const openNoSchedule = evaluateAccessSchedule({
    enabled: true,
    openAtMs: 0,
    closeAtMs: 0,
    nowMs: 1_700_000_000_000,
  });
  assert.equal(openNoSchedule.phase, 'open');
  assert.equal(openNoSchedule.isOpen, true);
  assert.equal(openNoSchedule.hasSchedule, false);
  assert.equal(openNoSchedule.nextChangeAtMs, null);

  const manualClosed = evaluateAccessSchedule({
    enabled: false,
    openAtMs: 1_700_000_000_000,
    closeAtMs: 1_700_003_600_000,
    nowMs: 1_700_001_000_000,
  });
  assert.equal(manualClosed.phase, 'manual_closed');
  assert.equal(manualClosed.isOpen, false);
  assert.equal(manualClosed.hasSchedule, true);
});

test('evaluateAccessSchedule handles before_open, exact boundaries, open, and after_close', () => {
  const openAt = 1_700_000_000_000;
  const closeAt = openAt + 3_600_000;

  const before = evaluateAccessSchedule({
    enabled: true,
    openAtMs: openAt,
    closeAtMs: closeAt,
    nowMs: openAt - 5_000,
  });
  assert.equal(before.phase, 'before_open');
  assert.equal(before.isOpen, false);
  assert.equal(before.remainingMs, 5_000);
  assert.equal(before.nextChangeAtMs, openAt);

  const atOpen = evaluateAccessSchedule({
    enabled: true,
    openAtMs: openAt,
    closeAtMs: closeAt,
    nowMs: openAt,
  });
  assert.equal(atOpen.phase, 'open');
  assert.equal(atOpen.isOpen, true);
  assert.equal(atOpen.remainingMs, 3_600_000);

  const atClose = evaluateAccessSchedule({
    enabled: true,
    openAtMs: openAt,
    closeAtMs: closeAt,
    nowMs: closeAt,
  });
  assert.equal(atClose.phase, 'open');
  assert.equal(atClose.isOpen, true);
  assert.equal(atClose.remainingMs, 0);

  const after = evaluateAccessSchedule({
    enabled: true,
    openAtMs: openAt,
    closeAtMs: closeAt,
    nowMs: closeAt + 1,
  });
  assert.equal(after.phase, 'after_close');
  assert.equal(after.isOpen, false);
  assert.equal(after.nextChangeAtMs, null);
});

test('evaluateAccessSchedule supports open-only and close-only schedules', () => {
  const t0 = 1_700_000_000_000;
  const openOnlyWaiting = evaluateAccessSchedule({
    enabled: true,
    openAtMs: t0 + 10_000,
    closeAtMs: 0,
    nowMs: t0,
  });
  assert.equal(openOnlyWaiting.phase, 'before_open');
  assert.equal(openOnlyWaiting.isOpen, false);

  const openOnlyActive = evaluateAccessSchedule({
    enabled: true,
    openAtMs: t0 - 10_000,
    closeAtMs: 0,
    nowMs: t0,
  });
  assert.equal(openOnlyActive.phase, 'open');
  assert.equal(openOnlyActive.nextChangeAtMs, null);

  const closeOnlyActive = evaluateAccessSchedule({
    enabled: true,
    openAtMs: 0,
    closeAtMs: t0 + 60_000,
    nowMs: t0,
  });
  assert.equal(closeOnlyActive.phase, 'open');
  assert.equal(closeOnlyActive.remainingMs, 60_000);

  const closeOnlyExpired = evaluateAccessSchedule({
    enabled: true,
    openAtMs: 0,
    closeAtMs: t0 - 1,
    nowMs: t0,
  });
  assert.equal(closeOnlyExpired.phase, 'after_close');
  assert.equal(closeOnlyExpired.isOpen, false);
});

test('validateScheduleWindow rejects close <= open when both bounds are set', () => {
  assert.equal(validateScheduleWindow(0, 0).valid, true);
  assert.equal(validateScheduleWindow(1000, 0).valid, true);
  assert.equal(validateScheduleWindow(0, 1000).valid, true);
  assert.equal(validateScheduleWindow(1000, 2000).valid, true);
  assert.equal(validateScheduleWindow(2000, 2000).valid, false);
  assert.equal(validateScheduleWindow(3000, 2000).valid, false);
});

test('formatCountdownParts produces Khmer and English countdowns', () => {
  const partsEn = formatCountdownParts((1 * 86400 + 2 * 3600 + 3 * 60 + 4) * 1000, 'en');
  assert.equal(partsEn.days, 1);
  assert.equal(partsEn.hours, 2);
  assert.equal(partsEn.minutes, 3);
  assert.equal(partsEn.seconds, 4);
  assert.equal(partsEn.formatted, '1d 02:03:04');

  const partsKm = formatCountdownParts((2 * 3600 + 15 * 60 + 9) * 1000, 'km');
  assert.equal(partsKm.formatted, '០២:១៥:០៩');
});

test('msToDateTimeLocalInput and dateTimeLocalInputToMs round-trip to minute precision', () => {
  const sample = new Date(2026, 11, 28, 14, 35, 0, 0).getTime();
  const str = msToDateTimeLocalInput(sample);
  assert.equal(str, '2026-12-28T14:35');
  assert.equal(dateTimeLocalInputToMs(str), sample);
  assert.equal(dateTimeLocalInputToMs(''), 0);
  assert.equal(msToDateTimeLocalInput(0), '');

  const kmDisplay = formatScheduleDateTime(sample, 'km');
  assert.ok(kmDisplay.includes('ធ្នូ'));
  const enDisplay = formatScheduleDateTime(sample, 'en');
  assert.ok(enDisplay.includes('December 28, 2026'));
});
