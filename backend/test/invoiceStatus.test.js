require('module-alias/register');
const { test } = require('node:test');
const assert = require('node:assert/strict');

const { statusAfterPayment } = require('@/utils/invoiceStatus');

test('fully paid → paid', () => {
  assert.equal(statusAfterPayment('pending', 'paid'), 'paid');
  assert.equal(statusAfterPayment('draft', 'paid'), 'paid');
  assert.equal(statusAfterPayment('sent', 'paid'), 'paid');
});

test('a paid bill that is no longer fully paid goes back to pending', () => {
  assert.equal(statusAfterPayment('paid', 'partially'), 'pending');
  assert.equal(statusAfterPayment('paid', 'unpaid'), 'pending');
});

test('part payments leave the status alone', () => {
  assert.equal(statusAfterPayment('pending', 'partially'), 'pending');
  assert.equal(statusAfterPayment('draft', 'partially'), 'draft');
  assert.equal(statusAfterPayment('sent', 'unpaid'), 'sent');
});

test('cancelled and refunded bills are never changed', () => {
  assert.equal(statusAfterPayment('cancelled', 'paid'), 'cancelled');
  assert.equal(statusAfterPayment('refunded', 'paid'), 'refunded');
});
