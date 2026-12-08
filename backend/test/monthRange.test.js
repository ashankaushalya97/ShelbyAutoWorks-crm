require('module-alias/register');
const { test } = require('node:test');
const assert = require('node:assert/strict');

const { monthRange, previousMonths } = require('@/utils/monthRange');

test('monthRange returns [start of month, start of next month)', () => {
  const { start, end } = monthRange('2026-03');
  assert.deepEqual(start, new Date(2026, 2, 1));
  assert.deepEqual(end, new Date(2026, 3, 1));
});

test('monthRange rolls December over into the next year', () => {
  const { start, end } = monthRange('2026-12');
  assert.deepEqual(start, new Date(2026, 11, 1));
  assert.deepEqual(end, new Date(2027, 0, 1));
});

test('monthRange rejects malformed input', () => {
  assert.equal(monthRange(undefined), null);
  assert.equal(monthRange('2026-3'), null);
  assert.equal(monthRange('2026-13'), null);
  assert.equal(monthRange('2026-00'), null);
  assert.equal(monthRange('march'), null);
});

test('previousMonths lists n months ending at the given month, oldest first', () => {
  assert.deepEqual(previousMonths('2026-02', 4), ['2025-11', '2025-12', '2026-01', '2026-02']);
});
