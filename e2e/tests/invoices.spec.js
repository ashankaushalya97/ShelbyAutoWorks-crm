const { test, expect } = require('../fixtures');
const { rowAction, searchSelect } = require('../lib/ui');
const { billedJob, pay, lkr } = require('../lib/run-data');

const invoiceRow = (page, invoice) => page.getByRole('row', { name: new RegExp(invoice.invoiceNumber) });

test('the list shows the full bill number, a coloured status tag and no Payment column', async ({ adminPage: page, adminApi, run }) => {
  const invoice = await billedJob(adminApi, run);
  expect(invoice.invoiceNumber).toMatch(/^INV-\d{6}-\d{3}$/);
  await page.goto('/invoice');
  const row = invoiceRow(page, invoice);
  await expect(row).toBeVisible();
  await expect(row.locator('.ant-tag')).toHaveCount(1);
  await expect(row.locator('.ant-tag')).toHaveClass(/ant-tag-(?!default)/);
  const headers = await page.locator('thead th').allInnerTexts();
  expect(headers.map((h) => h.trim())).not.toContain('Payment');
});

test('the old Record Payment page is gone', async ({ adminPage: page, adminApi, run }) => {
  const invoice = await billedJob(adminApi, run);
  await page.goto(`/invoice/pay/${invoice._id}`);
  await expect(page.getByText('Error 404')).toBeVisible();
});

test('create a bill from the form: customer search, vehicle and an item', async ({ adminPage: page, adminApi, run }) => {
  await page.goto('/invoice/create');
  const form = page.locator('form');
  await searchSelect(page, form, 'Customer', 'E2E Cus', run.customer.name);
  await form.locator('.ant-form-item').filter({ has: page.getByText('Vehicle', { exact: true }) })
    .locator('.ant-select-selector').click();
  await page.locator('.ant-select-dropdown:visible').getByText(run.vehicle.plate).click();
  await form.getByPlaceholder('Item Name').first().fill('E2E Wheel alignment');
  await form.locator('input[id$="items_0_quantity"]').fill('1');
  await form.locator('input[id$="items_0_price"]').fill('4500');
  await page.getByRole('button', { name: 'Save' }).first().click();

  await expect(page).toHaveURL(/\/invoice\/read\/[0-9a-f]{24}$/);
  await expect(page.getByText('E2E Wheel alignment')).toBeVisible();
  const id = page.url().split('/').pop();
  const saved = await adminApi.get(`invoice/read/${id}`);
  expect(String(saved.vehicle?._id || saved.vehicle)).toBe(run.vehicle._id);
  expect(saved.total).toBe(4500);
});

test('record a payment in full: the bill becomes Paid and the payment is listed', async ({ adminPage: page, adminApi, run }) => {
  // An amount no other test uses, to find this payment among the shared customer's
  const invoice = await billedJob(adminApi, run, [{ name: 'E2E Paid in full', quantity: 1, price: 11730 }]);
  await page.goto('/invoice');
  await rowAction(page, invoice.invoiceNumber, 'Record Payment');
  const modal = page.locator('.ant-modal:visible');
  await expect(modal).toContainText(`Paid in full — ${lkr(invoice.total)}`);
  await modal.getByRole('button', { name: 'Record payment' }).click();
  await expect(modal).toBeHidden();
  await expect(invoiceRow(page, invoice).locator('.ant-tag')).toHaveText(/paid/i);

  await page.goto('/payment');
  await expect(page.getByRole('row', { name: new RegExp(lkr(11730)) })).toContainText(run.customer.name);
});

test('a custom part payment leaves the bill partly paid', async ({ adminPage: page, adminApi, run }) => {
  const invoice = await billedJob(adminApi, run);
  await page.goto('/invoice');
  await rowAction(page, invoice.invoiceNumber, 'Record Payment');
  const modal = page.locator('.ant-modal:visible');
  await modal.getByText('Custom amount').click();
  await modal.getByLabel('Amount received (LKR)').fill('4000');
  await modal.getByRole('button', { name: 'Record payment' }).click();
  await expect(modal).toBeHidden();

  const saved = await adminApi.get(`invoice/read/${invoice._id}`);
  expect(saved.paymentStatus).toBe('partially');
  expect(saved.credit).toBe(4000);
  await expect(invoiceRow(page, invoice)).toContainText(lkr(4000));
});

test('paying more than the balance is refused', async ({ adminPage: page, adminApi, run }) => {
  const invoice = await billedJob(adminApi, run);
  await expect(pay(adminApi, invoice, invoice.total + 1)).rejects.toThrow(/Max Amount/);

  await page.goto('/invoice');
  await rowAction(page, invoice.invoiceNumber, 'Record Payment');
  const modal = page.locator('.ant-modal:visible');
  await modal.getByText('Custom amount').click();
  await modal.getByLabel('Amount received (LKR)').fill(String(invoice.total + 5000));
  await modal.getByRole('button', { name: 'Record payment' }).click();
  // The field caps the amount at the balance
  await expect(modal.getByLabel('Amount received (LKR)')).toHaveValue(String(invoice.total));
});

test('the mechanic cannot edit a paid bill; the admin can', async ({ adminPage, mechanicPage, adminApi, run }) => {
  const invoice = await billedJob(adminApi, run);
  await pay(adminApi, invoice, invoice.total);

  await mechanicPage.goto(`/invoice/read/${invoice._id}`);
  await expect(mechanicPage.getByRole('button', { name: 'Print Bill' })).toBeVisible();
  await expect(mechanicPage.getByRole('button', { name: 'Edit' })).toHaveCount(0);

  await adminPage.goto(`/invoice/read/${invoice._id}`);
  await expect(adminPage.getByRole('button', { name: 'Edit' })).toBeVisible();
});
