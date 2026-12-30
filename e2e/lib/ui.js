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
