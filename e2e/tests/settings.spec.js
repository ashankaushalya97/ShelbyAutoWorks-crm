const { test, expect } = require('../fixtures');
const { field } = require('../lib/ui');
const { billedJob } = require('../lib/run-data');

test('company details edited in settings show on the printed bill', async ({ adminPage: page, adminApi, run }) => {
  await page.goto('/settings/edit/company_settings');
  const form = page.locator('form').filter({ has: page.getByRole('button', { name: 'Save' }) });
  await field(form, 'Company Address').fill('E2E 1 Test Road, Minuwangoda');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(/updated|success/i).first()).toBeVisible();

  const invoice = await billedJob(adminApi, run);
  await page.goto(`/invoice/read/${invoice._id}`);
  const [popup] = await Promise.all([page.waitForEvent('popup'), page.getByRole('button', { name: 'Print Bill' }).click()]);
  await expect(popup.locator('body')).toContainText('E2E 1 Test Road, Minuwangoda');
  // teardown restores the address
});

test('admin adds a tax', async ({ adminPage: page }) => {
  await page.goto('/taxes');
  await page.getByRole('button', { name: 'Add New Tax' }).click();
  const form = page.locator('form').filter({ has: page.getByRole('button', { name: 'Submit' }) });
  await field(form, 'Name').fill('E2E VAT');
  await field(form, 'Value').fill('18');
  await form.getByRole('button', { name: 'Submit' }).click();
  await expect(page.getByRole('row', { name: /E2E VAT/ })).toContainText('18');
});
