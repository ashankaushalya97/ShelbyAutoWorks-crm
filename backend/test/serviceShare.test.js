require('module-alias/register');
const { test } = require('node:test');
const assert = require('node:assert/strict');

const { serviceShare } = require('@/utils/serviceShare');

test('no parts → full amount', () => {
  assert.equal(serviceShare(5000, { total: 5000, partsTotal: 0 }), 5000);
  assert.equal(serviceShare(5000, { total: 5000 }), 5000); // older invoices have no partsTotal
});

test('only the service share of a payment counts', () => {
  // services 4500 + parts 12500 = 17000
  assert.equal(serviceShare(17000, { total: 17000, partsTotal: 12500 }), 4500);
  assert.equal(serviceShare(8500, { total: 17000, partsTotal: 12500 }), 2250);
  assert.equal(serviceShare(1000, { total: 2000, partsTotal: 1000 }), 500);
});

test('discount reduces what the customer owes', () => {
  // 17000 bill with 1000 discount → customer pays 16000, of which 12500 is parts
  assert.equal(serviceShare(16000, { total: 17000, discount: 1000, partsTotal: 12500 }), 3500);
});

test('zero or negative denominator → full amount', () => {
  assert.equal(serviceShare(100, { total: 0, partsTotal: 0 }), 100);
  assert.equal(serviceShare(100, { total: 500, discount: 500, partsTotal: 200 }), 100);
});

test('rounded to cents', () => {
  assert.equal(serviceShare(100, { total: 300, partsTotal: 100 }), 66.67);
});
