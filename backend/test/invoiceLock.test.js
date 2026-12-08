require('module-alias/register');
const { test } = require('node:test');
const assert = require('node:assert/strict');

const { isInvoiceLocked, canModifyInvoice } = require('@/utils/invoiceLock');

test('draft/pending unpaid invoices are not locked', () => {
  assert.equal(isInvoiceLocked({ status: 'draft', paymentStatus: 'unpaid' }), false);
  assert.equal(isInvoiceLocked({ status: 'pending', paymentStatus: 'unpaid' }), false);
});

test('sent, paid and partially-paid invoices are locked', () => {
  assert.equal(isInvoiceLocked({ status: 'sent', paymentStatus: 'unpaid' }), true);
  assert.equal(isInvoiceLocked({ status: 'paid', paymentStatus: 'paid' }), true);
  assert.equal(isInvoiceLocked({ status: 'draft', paymentStatus: 'paid' }), true);
  assert.equal(isInvoiceLocked({ status: 'pending', paymentStatus: 'partially' }), true);
});

test('admin can modify any invoice', () => {
  assert.equal(canModifyInvoice('admin', { status: 'paid', paymentStatus: 'paid' }), true);
  assert.equal(canModifyInvoice('owner', { status: 'sent', paymentStatus: 'unpaid' }), true);
});

test('mechanic can modify only unlocked invoices', () => {
  assert.equal(canModifyInvoice('mechanic', { status: 'draft', paymentStatus: 'unpaid' }), true);
  assert.equal(canModifyInvoice('mechanic', { status: 'sent', paymentStatus: 'unpaid' }), false);
  assert.equal(
    canModifyInvoice('mechanic', { status: 'pending', paymentStatus: 'partially' }),
    false
  );
});
