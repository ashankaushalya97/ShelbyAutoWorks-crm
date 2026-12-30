const { test, expect } = require('../fixtures');
const { searchSelect } = require('../lib/ui');
const { quote } = require('../lib/run-data');

test('quotes are called Quotation, never Proforma Invoice', async ({ adminPage: page, adminApi, run }) => {
  const q = await quote(adminApi, run);
  await page.goto('/');
  await expect(page.getByRole('menuitem', { name: 'Quotation' })).toBeVisible();
  for (const path of ['/quote', '/quote/create', `/quote/read/${q._id}`]) {
    await page.goto(path);
    await expect(page.locator('.ant-menu-item').first()).toBeVisible();
    await expect(page.getByText(/proforma/i), path).toHaveCount(0);
  }
  await page.goto('/quote');
  await expect(page.getByText('Quotation List')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add New Quotation' })).toBeVisible();
  await page.goto(`/quote/read/${q._id}`);
  await expect(page.getByText(`Quotation # ${q.number}/${q.year}`)).toBeVisible();
});

// KNOWN BUG: the dashboard still says "Quote" and "Recent Quotes"
// (frontend/src/modules/DashboardModule/index.jsx:149,199)
test('the dashboard calls them Quotation too', async ({ adminPage: page }) => {
  test.fail(true, 'App bug: dashboard says Quote / Recent Quotes');
  await page.goto('/');
  await expect(page.getByText('Recent Quotations')).toBeVisible({ timeout: 5000 });
  await expect(page.getByText(/^Quote$|Recent Quotes/)).toHaveCount(0);
});

test('create a quotation from the form', async ({ adminPage: page, run }) => {
  await page.goto('/quote/create');
  const form = page.locator('form');
  await searchSelect(page, form, 'Client', 'E2E Cus', run.customer.name);
  await form.getByPlaceholder('Item Name').first().fill('E2E Timing belt kit');
  await form.locator('input[id$="items_0_quantity"]').fill('1');
  await form.locator('input[id$="items_0_price"]').fill('27500');
  // Unlike the bill form, the quotation form still requires a tax, with none pre-selected
  await form.locator('.ant-select').filter({ hasText: 'Select Tax Value' }).click();
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').first().click();
  await page.getByRole('button', { name: 'Save' }).first().click();
  await expect(page).toHaveURL(/\/quote\/read\/[0-9a-f]{24}$/);
  await expect(page.getByText('E2E Timing belt kit')).toBeVisible();
});

test('edit a quotation note', async ({ adminPage: page, adminApi, run }) => {
  const q = await quote(adminApi, run);
  await page.goto(`/quote/read/${q._id}`);
  await page.getByRole('button', { name: 'Edit' }).click();
  await expect(page).toHaveURL(new RegExp(`/quote/update/${q._id}`));
  await page.getByLabel('Note').fill('E2E price held for 14 days');
  await page.getByRole('button', { name: 'Save' }).first().click();
  await expect(page).toHaveURL(new RegExp(`/quote/read/${q._id}`));
  expect((await adminApi.get(`quote/read/${q._id}`)).notes).toBe('E2E price held for 14 days');
});

// KNOWN BUG: "Convert to Invoice" is shown, but the backend is the IDURAR stub that
// answers "Please Upgrade to Premium Version" and creates nothing
// (backend/src/controllers/appControllers/quoteController/convertQuoteToInvoice.js)
test('Convert to Invoice turns a quotation into a bill', async ({ adminPage: page, adminApi, run }) => {
  test.fail(true, 'App bug: quote convert is an IDURAR premium stub');
  const q = await quote(adminApi, run);
  const before = (await adminApi.get('invoice/list?items=100')).length;
  await page.goto(`/quote/read/${q._id}`);
  await page.getByRole('button', { name: 'Convert to Invoice' }).click();
  await expect.poll(async () => (await adminApi.get('invoice/list?items=100')).length, { timeout: 5000 }).toBe(before + 1);
});
