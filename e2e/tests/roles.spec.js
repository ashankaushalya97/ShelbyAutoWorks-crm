const { test, expect } = require('../fixtures');
const { sidebar } = require('../lib/ui');
const { api, login } = require('../lib/api');

const MECHANIC_MENU = ['Dashboard', 'Jobs', 'Customers', 'Vehicles', 'Invoices', 'Quotation', 'Payments', 'Expenses', 'Vendor Bills'];
const ADMIN_ONLY_MENU = ['Users', 'Staff', 'Payments Mode', 'Taxes', 'Settings'];
const ADMIN_ONLY_PATHS = ['/users', '/staff', '/settings', '/payment/mode', '/taxes', '/profile'];

test('the mechanic sidebar has only the mechanic items', async ({ mechanicPage: page }) => {
  await page.goto('/');
  await expect(sidebar(page)).toHaveText(MECHANIC_MENU);
});

test('the admin sidebar also has the admin items', async ({ adminPage: page }) => {
  await page.goto('/');
  await expect(sidebar(page).first()).toBeVisible();
  const items = await sidebar(page).allInnerTexts();
  for (const item of [...MECHANIC_MENU, ...ADMIN_ONLY_MENU]) expect(items).toContain(item);
});

for (const path of ADMIN_ONLY_PATHS) {
  test(`the mechanic is sent to the dashboard from ${path}`, async ({ mechanicPage: page }) => {
    await page.goto(path);
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByText('Monthly P&L')).toBeVisible();
  });
}

test('the backend refuses admin-only calls from the mechanic', async ({ run }) => {
  const mechanic = api(await login(run.mechanic.email, run.mechanic.password));
  await expect(mechanic.get('admin/list')).rejects.toThrow(/403/);
  await expect(mechanic.post('staff/create', { name: 'E2E nope' })).rejects.toThrow(/403/);
});
