import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dateError, dateInZone, readingError, reportRanges } from '../shared/readings.js';

test('validates calendar days and the configured time zone', () => {
  const now = new Date('2026-10-14T20:00:00Z');
  assert.equal(dateInZone('Asia/Kolkata', now), '2026-10-15');
  assert.match(dateError('2026-02-29', '2026-10-15'), /valid date/);
  assert.match(dateError('2026-10-16', '2026-10-15'), /future/);
  assert.equal(dateError('2024-02-29', '2026-10-15'), undefined);
});

test('validates required glucose values, integers, boundaries and slots', () => {
  const date = '2026-10-15';
  const check = (value, slot = 0) => readingError({ date, slot, value }, date);
  assert.match(check(''), /enter a glucose value/);
  for (const value of [39, 601, 110.5, '110']) assert.match(check(value), /whole number/);
  for (const value of [40, 600]) assert.equal(check(value), undefined);
  assert.match(check(110, 4), /time slot/);
});

test('computes inclusive periods through leap days and year boundaries', () => {
  assert.deepEqual(reportRanges('2024-03-15'), {
    daily: { from: '2024-03-15', to: '2024-03-15' },
    monthToDate: { from: '2024-03-01', to: '2024-03-15' },
    monthly: { from: '2024-02-01', to: '2024-02-29' },
  });
  assert.deepEqual(reportRanges('2026-01-01').monthly, { from: '2025-12-01', to: '2025-12-31' });
});
