require('module-alias/register');
const { test } = require('node:test');
const assert = require('node:assert/strict');

const { computeInvoiceTotals } = require('@/utils/invoiceTotals');

test('services only → partsTotal 0', () => {
  const r = computeInvoiceTotals({
    items: [
      { itemName: 'Oil change', quantity: 2, price: 2500 },
      { itemName: 'Filter', quantity: 1, price: 1200 },
    ],
  });
  assert.equal(r.subTotal, 6200);
  assert.equal(r.total, 6200);
  assert.equal(r.taxTotal, 0);
  assert.equal(r.partsTotal, 0);
  assert.deepEqual(
    r.items.map((i) => i.total),
    [5000, 1200]
  );
});

test('mixed lines', () => {
  const r = computeInvoiceTotals({
    items: [
      { itemName: 'Brake service', quantity: 1, price: 4500, kind: 'service' },
      { itemName: 'Front brake pads', quantity: 1, price: 12500, kind: 'part' },
    ],
  });
  assert.equal(r.subTotal, 17000);
  assert.equal(r.total, 17000);
  assert.equal(r.partsTotal, 12500);
});

test('missing kind defaults to service', () => {
  const r = computeInvoiceTotals({ items: [{ itemName: 'Wash', quantity: 1, price: 500 }] });
  assert.equal(r.items[0].kind, 'service');
  assert.equal(r.partsTotal, 0);
});

test('money is rounded', () => {
  const r = computeInvoiceTotals({
    items: [{ itemName: 'x', quantity: 1, price: 0.1 + 0.2, kind: 'part' }],
  });
  assert.equal(r.subTotal, 0.3);
  assert.equal(r.partsTotal, 0.3);
});
