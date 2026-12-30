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

  // KNOWN BUG: signed out (or after the 24h login expires), a bookmarked page shows
  // "Error 404" instead of the login form. AuthRouter's catch-all renders NotFound.
  test('a page that needs a login shows the login form', async ({ browser }) => {
    test.fail(true, 'App bug: signed-out deep links show Error 404 (frontend/src/router/AuthRouter.jsx)');
    const page = await freshPage(browser);
    await page.goto('/invoice');
    await expect(page.getByRole('heading', { name: 'Sign In' })).toBeVisible({ timeout: 5000 });
  });
});
