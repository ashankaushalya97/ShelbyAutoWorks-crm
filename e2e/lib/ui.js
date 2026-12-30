// UI helpers shared by the specs.
const { expect } = require('@playwright/test');

// Log in through the real form in `page` (a fresh, signed-out context)
async function loginAs(page, email, password) {
  await page.goto('/login');
  await page.getByLabel('Username or email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log In' }).click();
}

async function expectLoggedIn(page) {
  await expect(page).not.toHaveURL(/\/login/);
  await expect(page.getByRole('menuitem', { name: 'Dashboard' })).toBeVisible();
}

// The avatar dropdown in the header
async function openHeaderMenu(page) {
  await page.locator('header .ant-avatar').first().click();
  return page.locator('.ant-dropdown:visible .ant-dropdown-menu');
}

const sidebar = (page) => page.locator('.ant-menu-item');

// A signed-out page in its own context, closed by the caller's context teardown
async function freshPage(browser) {
  const context = await browser.newContext();
  return context.newPage();
}

const uniq = () => Math.random().toString(36).slice(2, 7);

module.exports = { loginAs, expectLoggedIn, openHeaderMenu, sidebar, freshPage, uniq };

// Pick an option in the Ant Design Select of the form item labelled `label` inside `scope`
async function choose(page, scope, label, option) {
  await scope.locator('.ant-form-item').filter({ has: page.getByText(label, { exact: true }) })
    .locator('.ant-select-selector').click();
  await page.locator('.ant-select-dropdown:visible').getByTitle(option).click();
}

module.exports.choose = choose;

// Open the "…" action menu on the list row containing `text`, and click `item`
async function rowAction(page, text, item) {
  const row = page.getByRole('row', { name: new RegExp(text) });
  await row.locator('.ant-dropdown-trigger').click();
  await page.locator('.ant-dropdown:visible').getByText(item, { exact: true }).click();
}

// Collect any API response with status >= 500 seen by `page`
function watchServerErrors(page) {
  const errors = [];
  page.on('response', (r) => {
    if (r.status() >= 500) errors.push(`${r.status()} ${r.request().method()} ${r.url()}`);
  });
  return errors;
}

// Type into an Ant Design async Select (search) inside the form item `label`, pick `option`
async function searchSelect(page, scope, label, text, option) {
  const item = scope.locator('.ant-form-item').filter({ has: page.getByText(label, { exact: true }) });
  await item.locator('.ant-select-selector').click();
  // The app searches 500 ms after typing stops; pick only once that search is back,
  // or its late results reopen the list over the next field
  // (selects that filter locally never search: give up waiting after 1.5 s)
  const searched = page
    .waitForResponse((r) => /\/search\?/.test(r.url()) && r.url().includes(encodeURIComponent(text)), { timeout: 1500 })
    .catch(() => {});
  await item.locator('input').first().pressSequentially(text, { delay: 50 });
  await searched;
  const list = page.locator('.ant-select-dropdown:visible');
  await list.getByText(option).first().click();
  await expect(list).toHaveCount(0);
}

Object.assign(module.exports, { rowAction, watchServerErrors, searchSelect });

// The input of the form row whose label reads exactly `label` (for forms whose
// labels aren't linked to their inputs, like the generic create/edit panels)
const field = (scope, label) =>
  scope
    .locator('.ant-form-item')
    .filter({ has: scope.page().locator('.ant-form-item-label label').getByText(label, { exact: true }) })
    .locator('input, textarea')
    .first();

module.exports.field = field;
