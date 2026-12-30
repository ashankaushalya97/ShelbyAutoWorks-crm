const { test, expect } = require('../fixtures');
const { billedJob, pay, quote, lkr } = require('../lib/run-data');
const { url } = require('../lib/api');

async function openPrint(page, button) {
  const [popup] = await Promise.all([page.waitForEvent('popup'), page.getByRole('button', { name: button }).click()]);
  await popup.waitForLoadState();
  return popup;
}

test('Print Bill shows the shop, bill, customer, vehicle, services, totals and status', async ({ adminPage: page, adminApi, run }) => {
  const invoice = await billedJob(adminApi, run, [
    { name: 'E2E Brake service', quantity: 1, price: 6000 },
    { name: 'E2E Wheel balancing', quantity: 4, price: 500 },
  ]);
  await pay(adminApi, invoice, invoice.total);
  await page.goto(`/invoice/read/${invoice._id}`);
  const bill = await openPrint(page, 'Print Bill');

  await expect(bill.locator('img.logo')).toBeVisible();
  const text = bill.locator('body');
  await expect(text).toContainText(invoice.invoiceNumber);
  await expect(text).toContainText('Bill To');
  await expect(text).toContainText(run.customer.name);
  await expect(text).toContainText('0770000001');
  await expect(text).toContainText(run.vehicle.plate);
  await expect(text).toContainText('Toyota');
  await expect(text).toContainText('E2E Brake service');
  await expect(text).toContainText('E2E Wheel balancing');
  await expect(text).toContainText(lkr(8000).replace('LKR ', ''));
  await expect(text).toContainText(/Status:\s*paid/i);
  await expect(text).not.toContainText('Valid until');
});

test('Print Quotation is titled Quotation, prepared for the customer, with a valid-until date and no status', async ({ adminPage: page, adminApi, run }) => {
  const q = await quote(adminApi, run);
  await page.goto(`/quote/read/${q._id}`);
  const doc = await openPrint(page, 'Print Quotation');
  const text = doc.locator('body');
  await expect(text).toContainText(`Quotation #${q.number}/${q.year}`);
  await expect(text).toContainText('Prepared For');
  await expect(text).toContainText(run.customer.name);
  await expect(text).toContainText('Valid until');
  await expect(text).toContainText('E2E Engine overhaul');
  await expect(text).not.toContainText('Status:');
  await expect(doc).toHaveTitle(/^Quotation #/);
});

test('a print link without a login token is refused', async ({ request, adminApi, run }) => {
  const invoice = await billedJob(adminApi, run);
  const res = await request.get(url(`invoice/print/${invoice._id}`));
  expect(res.status()).toBe(401);
});
