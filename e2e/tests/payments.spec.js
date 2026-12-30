const { test, expect } = require('../fixtures');
const { rowAction, field } = require('../lib/ui');
const { billedJob, pay, lkr } = require('../lib/run-data');

test('the payment list shows the customer, amount and payment method; open one', async ({ adminPage: page, adminApi, run }) => {
  const invoice = await billedJob(adminApi, run, [{ name: 'E2E Tune-up', quantity: 1, price: 7300 }]);
  const payment = await pay(adminApi, invoice, 7300);
  await page.goto('/payment');
  const row = page.getByRole('row', { name: new RegExp(lkr(7300)) }).first();
  await expect(row).toContainText(run.customer.name);
  await expect(row).toContainText('Pay by cash');

  await rowAction(page, lkr(7300), 'Show');
  await expect(page).toHaveURL(new RegExp(`/payment/read/${payment._id}`));
  await expect(page.getByText(lkr(7300)).first()).toBeVisible();
});

test("edit a payment's reference", async ({ adminPage: page, adminApi, run }) => {
  const invoice = await billedJob(adminApi, run, [{ name: 'E2E Diagnostics', quantity: 1, price: 2600 }]);
  const payment = await pay(adminApi, invoice, 2600);
  await page.goto(`/payment/update/${payment._id}`);
  await page.getByLabel('Reference').fill('E2E-SLIP-42');
  await page.getByRole('button', { name: 'Update' }).click();
  await expect.poll(async () => (await adminApi.get(`payment/read/${payment._id}`)).ref).toBe('E2E-SLIP-42');
});

test.describe('payment methods (admin)', () => {
  test('start with exactly the two defaults', async ({ adminPage: page }) => {
    await page.goto('/payment/mode');
    const rows = page.locator('tbody tr.ant-table-row');
    await expect(rows).toHaveCount(2);
    await expect(page.getByRole('row', { name: /Pay by cash/ })).toBeVisible();
    await expect(page.getByRole('row', { name: /Pay by bank transfer/ })).toBeVisible();
  });

  test('add a payment method', async ({ adminPage: page }) => {
    await page.goto('/payment/mode');
    await page.getByRole('button', { name: 'Add New Payment Mode' }).click();
    const form = page.locator('form').filter({ has: page.getByRole('button', { name: 'Submit' }) });
    await field(form, 'Payment Mode').fill('E2E Card');
    await field(form, 'Description').fill('E2E card machine');
    await form.getByRole('button', { name: 'Submit' }).click();
    await expect(page.getByRole('row', { name: /E2E Card/ })).toBeVisible();
  });
});
