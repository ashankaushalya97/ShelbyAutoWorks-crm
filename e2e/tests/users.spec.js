const { test, expect } = require('../fixtures');
const { loginAs, expectLoggedIn, freshPage, uniq, choose } = require('../lib/ui');
const { login } = require('../lib/api');

const row = (page, email) => page.getByRole('row', { name: new RegExp(email.replace(/[.+]/g, '\\$&')) });

// Each test works on a user it creates — never on admin or the shared mechanic
async function newUser(adminApi, role = 'mechanic') {
  const email = `e2e-user-${uniq()}@e2e.test`;
  const password = 'E2e-start-123';
  const user = await adminApi.post('admin/create', { name: 'E2E User', email, password, role });
  return { ...user, email, password };
}

test('admin adds a user through the form, who can then log in', async ({ adminPage: page, browser }) => {
  const email = `e2e-added-${uniq()}@e2e.test`;
  await page.goto('/users');
  await page.getByRole('button', { name: 'Add user' }).click();
  const modal = page.locator('.ant-modal:visible');
  await modal.getByLabel('First name').fill('E2E Added');
  await modal.getByLabel('Email (used to log in)').fill(email);
  await modal.getByLabel('Temporary password').fill('E2e-added-123');
  await choose(page, modal, 'Role', /^Mechanic/);
  await modal.getByRole('button', { name: 'Create user' }).click();
  await expect(row(page, email)).toContainText('mechanic');
  await expect(row(page, email)).toContainText('Active');

  const other = await freshPage(browser);
  await loginAs(other, email, 'E2e-added-123');
  await expectLoggedIn(other);
});

test('admin promotes a mechanic to admin', async ({ adminPage: page, adminApi }) => {
  const user = await newUser(adminApi);
  await page.goto('/users');
  await row(page, user.email).getByRole('button', { name: 'Edit' }).click();
  const modal = page.locator('.ant-modal:visible');
  await choose(page, modal, 'Role', /^Admin/);
  await modal.getByRole('button', { name: 'Save' }).click();
  await expect(row(page, user.email).locator('.ant-tag', { hasText: /^admin$/ })).toBeVisible();
});

test('reset password: the new one works and the old one does not', async ({ adminPage: page, adminApi }) => {
  const user = await newUser(adminApi);
  await page.goto('/users');
  await row(page, user.email).getByRole('button', { name: 'Reset password' }).click();
  const modal = page.locator('.ant-modal:visible');
  await modal.getByLabel('New password', { exact: true }).fill('E2e-reset-456');
  await modal.getByLabel('Confirm new password').fill('E2e-reset-456');
  await modal.getByRole('button', { name: 'Reset password' }).click();
  await expect(modal).toBeHidden();

  await expect(login(user.email, user.password)).rejects.toThrow();
  expect(await login(user.email, 'E2e-reset-456')).toBeTruthy();
});

test("disabling a user ends their open session", async ({ adminPage: page, adminApi, browser }) => {
  const user = await newUser(adminApi);
  const theirs = await freshPage(browser);
  await loginAs(theirs, user.email, user.password);
  await expectLoggedIn(theirs);

  await page.goto('/users');
  await row(page, user.email).getByRole('button', { name: 'Disable' }).click();
  await page.locator('.ant-popconfirm:visible').getByRole('button', { name: 'Disable' }).click();
  await expect(row(page, user.email)).toContainText('Disabled');

  await theirs.goto('/');
  await expect(theirs.getByRole('heading', { name: 'Sign In' })).toBeVisible();
});

test('admin cannot change their own role, disable or reset themselves', async ({ adminPage: page }) => {
  await page.goto('/users');
  const me = page.getByRole('row').filter({ has: page.locator('.ant-tag', { hasText: 'You' }) });
  await expect(me).toHaveCount(1);
  await expect(me.getByRole('button', { name: 'Disable' })).toHaveCount(0);
  await expect(me.getByRole('button', { name: 'Reset password' })).toHaveCount(0);
  await me.getByRole('button', { name: 'Edit' }).click();
  const modal = page.locator('.ant-modal:visible');
  await expect(modal.getByText("You can't change your own role.")).toBeVisible();
  await expect(modal.locator('.ant-select-disabled')).toHaveCount(1);
});
