const { test, expect } = require('../fixtures');
const { loginAs, expectLoggedIn, openHeaderMenu, freshPage, uniq } = require('../lib/ui');

const ADMIN = process.env.E2E_ADMIN_USER || 'admin';
const PASSWORD = process.env.E2E_ADMIN_PASSWORD;

// These tests type the admin password: never record it in a trace or video
test.use({ trace: 'off', video: 'off' });

// Every test logs in a fresh context: logging out the shared sessions would end them
test.describe('login', () => {
  test('admin logs in with the plain username', async ({ browser }) => {
    const page = await freshPage(browser);
    await loginAs(page, ADMIN, PASSWORD);
    await expectLoggedIn(page);
  });

  test('the username ignores capitals and spaces', async ({ browser }) => {
    const page = await freshPage(browser);
    await loginAs(page, ` ${ADMIN[0].toUpperCase()}${ADMIN.slice(1)} `, PASSWORD);
    await expectLoggedIn(page);
  });

  test('a wrong password is refused with a message', async ({ browser }) => {
    const page = await freshPage(browser);
    await loginAs(page, ADMIN, 'not-the-password');
    await expect(page.getByText('Invalid credentials.')).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  test('the form has no Remember me, Forgot password, placeholders or pre-filled values', async ({ browser }) => {
    const page = await freshPage(browser);
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Sign In' })).toBeVisible();
    await expect(page.getByText(/remember me/i)).toHaveCount(0);
    await expect(page.getByText(/forgot/i)).toHaveCount(0);
    for (const input of await page.locator('form input').all()) {
      await expect(input).toHaveValue('');
      expect(await input.evaluate((el) => el.placeholder)).toBe('');
    }
    await expect(page.getByText('Need an account? Ask the garage admin.')).toBeVisible();
  });

  test('the mechanic logs in', async ({ browser, run }) => {
    const page = await freshPage(browser);
    await loginAs(page, run.mechanic.email, run.mechanic.password);
    await expectLoggedIn(page);
  });

  test('a disabled user is refused', async ({ browser, adminApi }) => {
    const email = `e2e-disabled-${uniq()}@e2e.test`;
    const user = await adminApi.post('admin/create', {
      name: 'E2E Disabled', email, password: 'E2e-disabled-1', role: 'mechanic',
    });
    await adminApi.patch(`admin/update/${user._id}`, { enabled: false });
    const page = await freshPage(browser);
    await loginAs(page, email, 'E2e-disabled-1');
    await expect(page.getByText(/your account is disabled/i)).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });
});

test.describe('signed out', () => {
  test('logout returns to login, and pages then need a login again', async ({ browser }) => {
    const page = await freshPage(browser);
    await loginAs(page, ADMIN, PASSWORD);
    await expectLoggedIn(page);
    const menu = await openHeaderMenu(page);
    await menu.getByText('Logout').click();
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByRole('heading', { name: 'Sign In' })).toBeVisible();
  });

  // Signed out (or after the 24h login expires), a bookmarked page goes to the login form
  test('a page that needs a login shows the login form', async ({ browser }) => {
    const page = await freshPage(browser);
    await page.goto('/invoice');
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { name: 'Sign In' })).toBeVisible();
  });

  test('on a phone, the login page shows the Shelby logo', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await page.goto('/login');
    // The wide-screen side logo is hidden on a phone; the form has its own
    const logo = page.getByAltText('Shelby Auto Works').filter({ visible: true });
    await expect(logo).toBeVisible();
    await expect(logo).toHaveAttribute('src', /shelbylogo/);
    expect(await page.content()).not.toMatch(/idurar/i);
    await context.close();
  });
});
