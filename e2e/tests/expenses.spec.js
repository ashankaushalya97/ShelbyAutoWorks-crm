const { test, expect } = require('../fixtures');
const { rowAction, field, uniq } = require('../lib/ui');
const { lkr } = require('../lib/run-data');

const PAST = '2024-02'; // a fixed month only this file uses, so its totals are exact

// DD/MM/YYYY, the app's date format
const today = () => new Date().toLocaleDateString('en-GB');

async function logExpense(page, description, amount) {
  await page.goto('/expense');
  await page.getByRole('button', { name: 'Log Expense' }).click();
  const form = page.locator('form').filter({ has: page.getByRole('button', { name: 'Submit' }) });
  // The date starts as today
  await expect(field(form, 'Date')).toHaveValue(today());
  await field(form, 'Amount (LKR)').fill(String(amount));
  await form.locator('.ant-form-item').filter({ has: page.getByText('Category', { exact: true }) })
    .locator('.ant-select-selector').click();
  await page.locator('.ant-select-dropdown:visible').getByTitle('Tools').click();
  await field(form, 'Description').fill(description);
  await form.getByRole('button', { name: 'Submit' }).click();
  await expect(page.getByRole('row', { name: new RegExp(description) })).toBeVisible();
}

test('admin logs an expense; it shows in the current month', async ({ adminPage: page }) => {
  await logExpense(page, `E2E torque wrench ${uniq()}`, 8800);
  await expect(page.getByText(/Total — \w+ \d{4}/)).toBeVisible();
});

test('the mechanic logs an expense but has no Delete', async ({ mechanicPage: page }) => {
  const description = `E2E rags ${uniq()}`;
  await logExpense(page, description, 450);
  await page.locator('.ant-drawer:visible .ant-drawer-close').click(); // the add panel stays open
  await page.getByRole('row', { name: new RegExp(description) }).locator('.ant-dropdown-trigger').click();
  const menu = page.locator('.ant-dropdown:visible');
  await expect(menu.getByText('Edit', { exact: true })).toBeVisible();
  await expect(menu.getByText('Delete', { exact: true })).toHaveCount(0);
});

test.describe('filters and totals', () => {
  test.beforeAll(async ({ adminApi }) => {
    const day = (d) => `${PAST}-${String(d).padStart(2, '0')}T08:00:00.000Z`;
    await adminApi.post('expense/create', { date: day(3), amount: 1200, category: 'utilities', description: 'E2E electricity' });
    await adminApi.post('expense/create', { date: day(9), amount: 30000, category: 'rent', description: 'E2E rent' });
    await adminApi.post('expense/create', { date: day(20), amount: 800, category: 'utilities', description: 'E2E water' });
  });

  async function pickMonth(page, month) {
    const input = page.getByPlaceholder('All months');
    await input.click();
    await input.fill(month);
    await input.press('Enter');
  }

  test('a month shows only its expenses, with the header total matching', async ({ adminPage: page }) => {
    await page.goto('/expense');
    await pickMonth(page, PAST);
    await expect(page.getByText('Total — February 2024 (3 entries)')).toBeVisible();
    await expect(page.locator('.ant-statistic').filter({ hasText: 'Total —' })).toContainText(lkr(32000));
    await expect(page.locator('tbody tr.ant-table-row')).toHaveCount(3);
  });

  test('a category narrows the month and the total follows', async ({ adminPage: page }) => {
    await page.goto('/expense');
    await pickMonth(page, PAST);
    await page.locator('.ant-select').filter({ hasText: 'All categories' }).click();
    await page.locator('.ant-select-dropdown:visible').getByTitle('Utilities').click();
    await expect(page.getByText('Total — February 2024 (2 entries)')).toBeVisible();
    await expect(page.locator('.ant-statistic').filter({ hasText: 'Total —' })).toContainText(lkr(2000));
  });

  test('deleting an expense updates the total (admin)', async ({ adminPage: page, adminApi }) => {
    await adminApi.post('expense/create', { date: `${PAST}-25T08:00:00.000Z`, amount: 999, category: 'other', description: 'E2E delete me' });
    await page.goto('/expense');
    await pickMonth(page, PAST);
    await expect(page.locator('.ant-statistic').filter({ hasText: 'Total —' })).toContainText(lkr(32999));
    await rowAction(page, 'E2E delete me', 'Delete');
    await page.locator('.ant-modal:visible').getByRole('button', { name: /delete|ok/i }).click();
    await expect(page.locator('.ant-statistic').filter({ hasText: 'Total —' })).toContainText(lkr(32000));
  });
});
