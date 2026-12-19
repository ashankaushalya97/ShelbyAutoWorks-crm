require('module-alias/register');
const { test } = require('node:test');
const assert = require('node:assert/strict');

const {
  JOB_STATUSES,
  canTransition,
  nextJobNumber,
} = require('@/controllers/appControllers/jobController/jobRules');

test('job statuses', () => {
  assert.deepEqual(JOB_STATUSES, ['open', 'waiting_parts', 'completed', 'billed', 'cancelled']);
});

test('allowed status changes', () => {
  for (const [from, to] of [
    ['open', 'waiting_parts'],
    ['waiting_parts', 'open'],
    ['open', 'completed'],
    ['waiting_parts', 'completed'],
    ['completed', 'open'],
    ['open', 'cancelled'],
    ['waiting_parts', 'cancelled'],
  ]) {
    assert.equal(canTransition(from, to), true, `${from} → ${to}`);
  }
});

test('disallowed status changes', () => {
  for (const [from, to] of [
    ['completed', 'cancelled'],
    ['completed', 'waiting_parts'],
    ['open', 'billed'],
    ['completed', 'billed'], // only the billing action may set billed
    ['open', 'open'],
    ['open', 'bogus'],
  ]) {
    assert.equal(canTransition(from, to), false, `${from} → ${to}`);
  }
});

test('billed and cancelled are final', () => {
  for (const from of ['billed', 'cancelled']) {
    for (const to of JOB_STATUSES) assert.equal(canTransition(from, to), false, `${from} → ${to}`);
  }
});

test('job numbers run per month', () => {
  const dec = new Date(2026, 11, 19);
  assert.equal(nextJobNumber(null, dec), 'JOB-202612-001');
  assert.equal(nextJobNumber('JOB-202612-009', dec), 'JOB-202612-010');
  assert.equal(nextJobNumber('JOB-202611-041', dec), 'JOB-202612-001');
  assert.equal(nextJobNumber('JOB-202612-999', dec), 'JOB-202612-1000');
});
