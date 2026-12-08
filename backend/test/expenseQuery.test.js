require('module-alias/register');
const { test } = require('node:test');
const assert = require('node:assert/strict');

const buildExpenseQuery = require('@/controllers/appControllers/expenseController/buildExpenseQuery');

test('no filters → all non-removed expenses', () => {
  assert.deepEqual(buildExpenseQuery({}), { removed: false });
});

test('month filter → date range for that month', () => {
  assert.deepEqual(buildExpenseQuery({ month: '2026-03' }), {
    removed: false,
    date: { $gte: new Date(2026, 2, 1), $lt: new Date(2026, 3, 1) },
  });
});

test('category filter accepts known categories only', () => {
  assert.deepEqual(buildExpenseQuery({ category: 'parts' }), { removed: false, category: 'parts' });
  assert.deepEqual(buildExpenseQuery({ category: 'bogus' }), { removed: false });
});

test('malformed month and non-string values are ignored', () => {
  assert.deepEqual(buildExpenseQuery({ month: '2026-13' }), { removed: false });
  // e.g. ?category[$ne]=x arrives as an object — must not reach the query
  assert.deepEqual(buildExpenseQuery({ category: { $ne: 'x' } }), { removed: false });
});
