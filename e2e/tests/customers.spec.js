const { test, expect } = require('../fixtures');
const { rowAction, watchServerErrors, uniq, field } = require('../lib/ui');

async function addCustomer(page, first, last, phone) {
  await page.goto('/customer');
  await page.getByRole('button', { name: 'Add New Client' }).click();
  const form = page.locator('form').filter({ has: page.getByRole('button', { name: 'Submit' }) });
  await field(form, 'First Name').fill(first);
  await field(form, 'Last Name').fill(last);
  await field(form, 'Phone').fill(phone);
  await form.getByRole('button', { name: 'Submit' }).click();
  await expect(page.getByRole('row', { name: new RegExp(`${first}.*${last}`) })).toBeVisible();
}

test('admin adds a customer', async ({ adminPage: page }) => {
  await addCustomer(page, `E2E Ann ${uniq()}`, 'Perera', '0771111111');
});

test('the mechanic adds a customer', async ({ mechanicPage: page }) => {
  await addCustomer(page, `E2E Mech ${uniq()}`, 'Silva', '0772222222');
});

test('the phone must be a Sri Lankan number', async ({ adminPage: page }) => {
  await page.goto('/customer');
  await page.getByRole('button', { name: 'Add New Client' }).click();
  const form = page.locator('form').filter({ has: page.getByRole('button', { name: 'Submit' }) });
  const phone = field(form, 'Phone');
  await expect(phone).toHaveAttribute('placeholder', 'e.g. 077 123 4567');
  const error = form.getByText('Enter a Sri Lankan number, e.g. 077 123 4567');
  for (const bad of ['12345', '+1 202 555 0143', '077 123 456']) {
    await phone.fill(bad);
    await expect(error, bad).toBeVisible();
  }
  for (const good of ['077 123 4567', '+94 77 123 4567', '011-234-5678']) {
    await phone.fill(good);
    await expect(error, good).toHaveCount(0);
  }
});

test('edit a customer phone number', async ({ adminPage: page, adminApi }) => {
  const first = `E2E Edit ${uniq()}`;
  await adminApi.post('client/create', { firstName: first, lastName: 'Fernando', phone: '0773333333' });
  await page.goto('/customer');
  await rowAction(page, first, 'Edit');
  const form = page.locator('form').filter({ has: page.getByRole('button', { name: 'Save' }) });
  await field(form, 'Phone').fill('0774444444');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('row', { name: new RegExp(first) })).toContainText('0774444444');
});

test('search finds a customer by name', async ({ adminPage: page, adminApi }) => {
  const first = `E2E Find ${uniq()}`;
  await adminApi.post('client/create', { firstName: first, lastName: 'Jayasuriya', phone: '0775555555' });
  await page.goto('/customer');
  await page.getByPlaceholder('Search').fill(first);
  await expect(page.getByRole('row', { name: new RegExp(first) })).toBeVisible();
  await expect(page.getByRole('row', { name: /E2E Customer/ })).toHaveCount(0);
});

test('search with regex characters gives no error', async ({ adminPage: page }) => {
  const errors = watchServerErrors(page);
  await page.goto('/customer');
  await page.getByPlaceholder('Search').fill('a+b(');
  await page.waitForLoadState('networkidle');
  await expect(page.locator('.ant-notification-notice-error')).toHaveCount(0);
  expect(errors).toEqual([]);
});
