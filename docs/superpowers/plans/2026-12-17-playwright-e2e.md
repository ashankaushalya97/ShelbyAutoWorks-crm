# Playwright UI Automation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A self-contained Playwright suite (`cd e2e && npm test`) that drives the real app as admin and mechanic and covers every area of the garage spec, without ever touching the Atlas database.

**Architecture:** A new top-level `e2e/` package. Playwright's `webServer` starts a throwaway MongoDB (`mongodb-memory-server`, port 27199), the backend (8899) and the Vite frontend in `e2e` mode (3100). A `setup` project seeds the DB directly and logs in each role through the real login form, saving `storageState`. Specs create their own preconditions through the HTTP API and test behaviour through the UI.

**Tech Stack:** `@playwright/test` (Chromium), `mongodb-memory-server`, `mongodb` driver, `bcryptjs`; app = Express/Mongoose backend + React/Vite/Ant Design frontend.

**Spec:** `docs/superpowers/specs/2026-12-17-playwright-e2e-design.md` (and the app spec it covers: `docs/superpowers/specs/2026-06-02-garage-crm-design.md`)

## Global Constraints

- Node **20.9.0** for every process (`nvm use`; `e2e/.nvmrc`). The backend crashes on Node 26.
- Ports: MongoDB **27199**, backend **8899**, frontend **3100**. Never 8888/3000 (dev servers, connected to Atlas). `reuseExistingServer: false` and `--strictPort` everywhere.
- Test DB URI: **`mongodb://127.0.0.1:27199/shelby-e2e`**. `seed.js` throws `Refusing to seed a non-test database` for any other host or db name.
- Every browser context aborts requests to `http://localhost:8888/**`.
- Backend env for tests: `DATABASE`, `PORT=8899`, `JWT_SECRET=e2e-only`. Do not edit `backend/.env`.
- Frontend runs with `vite --mode e2e --port 3100 --strictPort`, reading `frontend/.env.e2e`.
- Chromium only, `workers: 1`, `retries: 0`, `trace: 'retain-on-failure'`, `screenshot: 'only-on-failure'`, `video: 'retain-on-failure'`.
- Selectors: `getByRole` / `getByLabel` / `getByText` first. A `data-testid` may be added to app code only where those cannot work; list each one in the task's Files block.
- Test records use unique names via `uniq(prefix)` (e.g. `E2E Customer 7f3a`).
- Money in the UI renders as `LKR 1,234.00` (en-LK, 2 decimals) — assert that exact format.
- Known spec gaps are `test.fail()` with the comment `// Spec gap — see docs/superpowers/pending-items-manifest.md #13`: mechanic edits expense (§5), mechanic name on bill (§8), staff deactivate (§6).
- Seeded users (password for all: `E2e-pass-123`): `admin@e2e.test` (admin), `partner@e2e.test` (admin), `mechanic@e2e.test` (mechanic), `disabled@e2e.test` (mechanic, `enabled: false`).
- Fixed P&L month: **2024-01**.
- Commit after each task on branch `fix/pending-items`, message prefix `test(e2e):`.

## Review Focus

1. **Dev servers already running on 8888/3000** (the normal state while developing) — the suite must still run on its own ports and pass, and a stray request to 8888 must fail the test rather than reach Atlas. → Task 1, Step 6.
2. **Running the suite twice in a row** — the second run must start clean (DB wiped, fresh logins); no leftover `.auth/*.json` tokens from the previous run may be accepted. → Task 1, Step 7.
3. **Ant Design dropdowns and selects render in a portal and animate** — option clicks must wait for the option, not use fixed sleeps; `page.waitForTimeout` is banned. → Task 2 helper `pickOption`, used by every later task.
4. **Running on the last day of a month / just after midnight** — tests that create records "today" and then filter by the current month must derive the month from the same clock as the app (browser `dayjs()`), never hard-code it. → Task 9, Step 1 (`expenses default to the current month`).
5. **A mechanic opening an admin page by URL** (bookmarked link) — must land on the dashboard, not a blank or erroring page. → Task 4, Step 1 (`mechanic direct URLs redirect`).

---

### Task 1: Self-contained test stack, seed, and safe login setup

**Files:**
- Create: `e2e/package.json`, `e2e/.nvmrc`, `e2e/.gitignore`, `e2e/playwright.config.js`
- Create: `e2e/scripts/test-db.js`
- Create: `e2e/fixtures/seed.js`, `e2e/fixtures/constants.js`
- Create: `e2e/tests/setup/auth.setup.js`, `e2e/tests/smoke.spec.js`
- Create: `frontend/.env.e2e`

**Interfaces:**
- Produces (`e2e/fixtures/constants.js`): `DB_URI`, `API_URL = 'http://localhost:8899/api/'`, `APP_URL = 'http://localhost:3100'`, `DEV_BACKEND = 'http://localhost:8888'`, `PASSWORD = 'E2e-pass-123'`, `USERS = { admin, partner, mechanic, disabled }` (each `{ email, name, role, enabled }`), `AUTH_FILE = { admin: '.auth/admin.json', mechanic: '.auth/mechanic.json' }`.
- Produces (`e2e/fixtures/seed.js`): `async seed(): Promise<void>` — asserts URI safety, drops `shelby-e2e`, inserts settings from `backend/src/setup/defaultSettings/*.json`, `taxes` `{ taxName: 'Tax 0%', taxValue: 0, isDefault: true }`, `paymentmodes` `{ name: 'Default Payment', description: 'Cash', isDefault: true }`, and the four `USERS` with `adminpasswords` docs (`salt` = random, `password = bcrypt.hashSync(salt + PASSWORD)`, `emailVerified: true`, `loggedSessions: []`). Uses the `mongodb` driver directly (not the backend's Mongoose models). Collection names: `settings`, `taxes`, `paymentmodes`, `admins`, `adminpasswords`. Default fields: `removed: false`, `enabled: true` (except `disabled@`), `created: new Date()`.
- Produces (`auth.setup.js`): `.auth/admin.json`, `.auth/mechanic.json` storage states.

- [ ] **Step 1: Scaffold the package**

`e2e/package.json` scripts: `"test": "playwright test"`, `"test:ui": "playwright test --ui"`, `"report": "playwright show-report"`. devDependencies: `@playwright/test`, `mongodb-memory-server`, `mongodb`, `bcryptjs`. `e2e/.gitignore`: `node_modules/`, `.auth/`, `test-results/`, `playwright-report/`. `frontend/.env.e2e`:
```
VITE_DEV_REMOTE=remote
VITE_BACKEND_SERVER=http://localhost:8899/
VITE_FILE_BASE_URL=http://localhost:8899/
```
Run: `cd e2e && nvm use && npm install && npx playwright install chromium` — Expected: installs without errors.

- [ ] **Step 2: `scripts/test-db.js`** — start `MongoMemoryServer.create({ instance: { port: 27199, ip: '127.0.0.1' } })`, log `test-db ready`, stay alive, stop on SIGINT/SIGTERM.

- [ ] **Step 3: `playwright.config.js`** — settings from Global Constraints; `webServer` array in this order: test-db (`port: 27199`), backend (`command: 'node src/server.js'`, `cwd: '../backend'`, env per Global Constraints, `url: 'http://localhost:8899/api/login'` — any HTTP response counts as up), frontend (`command: 'npx vite --mode e2e --port 3100 --strictPort'`, `cwd: '../frontend'`, `url: APP_URL`); all `reuseExistingServer: false`, `timeout: 120_000`. Projects: `setup` (`testMatch: /.*\.setup\.js/`), `chromium` (`dependencies: ['setup']`, `use.baseURL: APP_URL`).

- [ ] **Step 4: Write `tests/setup/auth.setup.js` and `tests/smoke.spec.js`**

`auth.setup.js`: test `seed and log in each role` — calls `seed()`; for admin and mechanic: open `/login`, fill Email/Password, click **Log in**, `expect(page).toHaveURL(APP_URL + '/')`, assert the first API response URL starts with `http://localhost:8899/` (`page.waitForResponse(r => r.url().includes('/api/'))`), save `storageState` to `AUTH_FILE[role]`. Every context in setup aborts `DEV_BACKEND/**` (`context.route`).
`smoke.spec.js`: test `admin lands on dashboard` — with `storageState: AUTH_FILE.admin`, `goto('/')`, expect text `Monthly P&L` visible.

- [ ] **Step 5: Run** `cd e2e && npm test` — Expected: `setup` + `smoke` pass (2 passed).

- [ ] **Step 6: Review Focus #1** — with the real dev servers running on 8888/3000, run `npm test` again. Expected: still 2 passed. Then add test `seed refuses a non-test database` to `smoke.spec.js`: calling `seed({ uri: 'mongodb+srv://x@cluster.mongodb.net/test' })` rejects with `Refusing to seed a non-test database` (make `seed` accept an optional `{ uri }` override for this). Run — Expected: 3 passed.

- [ ] **Step 7: Review Focus #2** — run `npm test` twice in a row. Expected: both runs fully pass; `.auth/*.json` are rewritten on the second run (mtime changes).

- [ ] **Step 8: Commit** — `git add e2e frontend/.env.e2e && git commit -m "test(e2e): self-contained Playwright stack with seeded test DB"`

---

### Task 2: Shared fixtures, API helper, and login/logout tests

**Files:**
- Create: `e2e/fixtures/test.js`, `e2e/fixtures/api.js`, `e2e/fixtures/ui.js`
- Create: `e2e/tests/auth.spec.js`

**Interfaces:**
- Consumes: Task 1 constants.
- Produces (`fixtures/test.js`): `test` (extended from `@playwright/test`) with fixtures `adminPage: Page`, `mechanicPage: Page` (each its own context from `AUTH_FILE`, with the 8888 block route), `api: Api` (logged in as admin), and re-export of `expect`. Also `uniq(prefix: string): string` → `` `${prefix} ${random4hex}` ``.
- Produces (`fixtures/api.js`): `class Api` — `static async login(email, password): Api`; `get(path)`, `post(path, body)`, `patch(path, body)` returning parsed JSON and throwing on `success !== true`; convenience creators returning the created doc: `createCustomer({ firstName, lastName, phone })`, `createVehicle({ customer, make, model, year, licensePlate })`, `createInvoice({ client, vehicle?, status = 'draft', date = today, items: [{ itemName, quantity, price }] })` (fills `expiredDate = date + 30d`, `taxRate: 0`, `total` per item = quantity × price), `createExpense({ date, amount, category, description })`, `createUser({ name, email, role, password = PASSWORD })`, `setUser(id, changes)`.
- Produces (`fixtures/ui.js`): `pickOption(page, fieldLabel: string, optionText: string)` — clicks the Ant Select/AutoComplete under that label, types `optionText` when it's searchable, waits for `getByRole('option', { name })` and clicks it; `rowMenu(page, rowText: string)` → opens the "…" action menu of the table row containing `rowText` and returns the menu locator; `money(n: number): string` → `LKR 1,234.00`.

- [ ] **Step 1: Write `tests/auth.spec.js`** (no storage state)
  - `login form has no sign-up link and is not pre-filled` — `goto('/login')`; Email and Password inputs have value `''`; `getByText(/register|sign up/i)` count 0; text `Need an account? Ask the garage admin.` visible.
  - `wrong password shows an error and stays on login` — error notification contains `Invalid credentials`; URL still `/login`.
  - `disabled user cannot log in` — `disabled@e2e.test`; notification contains `Your account is disabled`.
  - `mechanic logs in and lands on dashboard` — URL `/`, `Monthly P&L` visible.
  - `logout returns to login` — as admin via UI login, open the header avatar menu → **Logout**; URL `/login`; `goto('/')` redirects to `/login`.

- [ ] **Step 2: Run** `npx playwright test tests/auth.spec.js` — Expected: 5 passed.

- [ ] **Step 3: Verify the tests can fail** — temporarily change the expected disabled-account message to `XYZ`; run; Expected: 1 failed. Revert.

- [ ] **Step 4: Commit** — `test(e2e): shared fixtures, API helper, login tests`

---

### Task 3: User management (admin Users page)

**Files:**
- Create: `e2e/tests/users.spec.js`

**Interfaces:**
- Consumes: `adminPage`, `mechanicPage`, `api` (`createUser`, `setUser`), `uniq`. The Users page has inline row buttons, so `rowMenu` isn't used.

- [ ] **Step 1: Write the tests**
  - `admin adds a mechanic who can then log in` — **Users → Add user**, fill First name / Email (`uniq('m').replace(' ','')+'@e2e.test'`) / Temporary password `Spanner-123` / Role **Mechanic**, **Create user**; row with that email shows tag `mechanic` and `Active`; new context logs in with it → lands on `/`.
  - `admin changes a user's role` — user created via `api.createUser`; **Edit** → Role **Admin** → **Save**; row tag `admin`.
  - `disabling a user signs out their open session` — mechanic user via API; second context logs in as that user and is on `/customer`; admin clicks **Disable** → confirm; in the user's context reload → URL `/login`.
  - `reset password: new one works` — user via API; **Reset password** → New + Confirm `Wrench-4567` → **Reset password**; fresh login with new password lands on `/`; with old password shows `Invalid credentials`.
  - `admin's own row has no Disable or Reset password` — row containing `admin@e2e.test` has tag `You` and no `Disable`/`Reset password` buttons; its Edit dialog has the Role select disabled with text `You can't change your own role.`
  - `demo account warning` — `api.createUser({ email: 'admin@admin.com', role: 'admin', ... })`; reload Users → alert `The default admin@admin.com account is still active` visible; `api.setUser(id, { enabled: false })`; reload → alert gone.
  - `mechanic cannot reach Users` — `mechanicPage.goto('/users')` → URL `/`; sidebar has no `Users` link.

- [ ] **Step 2: Run** `npx playwright test tests/users.spec.js` — Expected: 7 passed.

- [ ] **Step 3: Verify the tests can fail** — expect tag `admin` in the "adds a mechanic" test; run; Expected: 1 failed. Revert.

- [ ] **Step 4: Commit** — `test(e2e): user management`

---

### Task 4: Role-based navigation and route guards

**Files:**
- Create: `e2e/tests/roles.spec.js`

- [ ] **Step 1: Write the tests**
  - `mechanic sidebar shows only day-to-day items` — sidebar links exactly: Dashboard, Customers, Vehicles, Invoices, Quote, Payments, Expenses (use the visible labels from `NavigationContainer.jsx`); none of: Staff, Payments Mode, Taxes, Settings, Users, About.
  - `admin sidebar shows everything` — the mechanic set plus Users, Staff, Payments Mode, Taxes, Settings, About.
  - `mechanic direct URLs redirect` (Review Focus #5) — for each of `/settings`, `/settings/edit/company_settings`, `/staff`, `/taxes`, `/payment/mode`, `/users`: `goto(url)` → URL becomes `APP_URL + '/'` and `Monthly P&L` is visible.

- [ ] **Step 2: Run** — Expected: 3 passed.
- [ ] **Step 3: Verify can fail** — add `Taxes` to the expected mechanic list; Expected: 1 failed. Revert.
- [ ] **Step 4: Commit** — `test(e2e): role navigation and guards`

---

### Task 5: Customers and vehicles

**Files:**
- Create: `e2e/tests/customers.spec.js`, `e2e/tests/vehicles.spec.js`

- [ ] **Step 1: Write the tests**
  - `customers.spec`: for both `adminPage` and `mechanicPage` (`for (const role of ['admin','mechanic'])` generating named tests): `<role> creates, edits and searches a customer` — **Add new** customer with First Name / Last Name (`uniq`) / Phone `0771234567`; appears in list; `rowMenu` → **Edit** → Phone `0779999999` → save; row shows new phone; typing the last name in the search box filters the list to that row.
  - `vehicles.spec`: `create a vehicle for a customer` — customer via API; on Vehicles **Add new**: `pickOption(page, 'Owner (Customer)', name)`, Make `Toyota`, Model `Hilux`, Year `2019`, Licence Plate `uniq('WP')`; list row shows plate, `Toyota`, `Hilux`.

- [ ] **Step 2: Run** — Expected: 3 passed.
- [ ] **Step 3: Verify can fail** — expect make `Nissan`; Expected: 1 failed. Revert.
- [ ] **Step 4: Commit** — `test(e2e): customers and vehicles`

---

### Task 6: Invoices — create, pay, lock

**Files:**
- Create: `e2e/tests/invoices.spec.js`

**Interfaces:**
- Consumes: `api.createCustomer`, `api.createVehicle`, `api.createInvoice`, `pickOption`, `rowMenu`, `money`.

- [ ] **Step 1: Write the tests**
  - `vehicle list follows the selected customer` — two customers via API, each with one vehicle (plates `uniq('AA')`, `uniq('BB')`); Invoices → **Add new**; pick customer A; open Vehicle select → options contain A's plate only.
  - `quick-add customer and vehicle from the invoice form` — use the add buttons beside Customer and Vehicle (modals **Add New Customer** / vehicle modal; fields per `InvoiceForm.jsx` placeholders); after saving, Customer and Vehicle fields show the new values.
  - `line items compute totals and there is no tax field` — items `Oil change` qty 2 × 2500 and `Filter` qty 1 × 1200; Sub Total shows `money(6200)`, Total `money(6200)`; `getByText(/tax/i)` count 0 inside the form.
  - `marking an invoice paid records one payment for the total` — create via UI with Status **Paid**, save; Payments page shows exactly one row for that customer with amount `money(6200)`; invoice list row shows payment `paid`.
  - `partial payment sets status partially` — draft invoice via API (total 5000); `rowMenu` → **Record Payment** → amount `2000` → save; invoice row payment status `partially`.
  - `mechanic: Edit/Delete hidden on a paid invoice, Edit shown on a draft` — two invoices via API (`status: 'paid'` and `'draft'`); as mechanic, paid row menu has neither **Edit** nor **Delete**; draft row menu has **Edit** and no **Delete**; paid invoice read page has no **Edit** button.
  - `admin can edit a paid invoice` — paid invoice via API; admin `rowMenu` → **Edit**, change note, save → read page shows the new note.

- [ ] **Step 2: Run** — Expected: 7 passed.
- [ ] **Step 3: Verify can fail** — expect Total `money(6300)`; Expected: 1 failed. Revert.
- [ ] **Step 4: Commit** — `test(e2e): invoices create, pay and lock`

---

### Task 7: Print bill

**Files:**
- Create: `e2e/tests/print.spec.js`

- [ ] **Step 1: Write the tests** — precondition via API: customer `Kamal <uniq>` phone `0771112222`; vehicle Toyota Hilux 2019 plate `uniq('WP')`; invoice with that vehicle, items `Oil change` 2 × 2500, notes `Check brakes next visit`, `status: 'paid'`. Open `/invoice/read/:id`, `const popup = page.waitForEvent('popup')`, click **Print Bill**.
  - `bill shows shop, customer, vehicle, items, totals and status` — popup contains: `Shelby Auto Works`, `145/A, Kurunegala Rd, Minuwangoda`, `0767419125`, the customer name and `0771112222`, `Toyota Hilux`, `(2019)`, the plate, `Oil change`, `money(5000)` (subtotal and total), `paid`, `Check brakes next visit`; and no text matching `/tax/i`.
  - `bill shows the mechanic who created it` — **`test.fail()`** (spec gap §8): invoice created as `mechanic@e2e.test` (use `Api.login(USERS.mechanic.email, PASSWORD)`); popup contains the mechanic's name.

- [ ] **Step 2: Run** — Expected: 1 passed, 1 expected failure (reported as passed by Playwright).
- [ ] **Step 3: Verify can fail** — expect phone `0760000000` in the first test; Expected: 1 failed. Revert.
- [ ] **Step 4: Commit** — `test(e2e): print bill`

---

### Task 8: Quotes and payments

**Files:**
- Create: `e2e/tests/quotes.spec.js`, `e2e/tests/payments.spec.js`

- [ ] **Step 1: Write the tests**
  - `quotes.spec`: `create a quote and convert it to an invoice` — customer via API; Quote → **Add new**, one item `Service` 1 × 8000, save; read page → **Convert to Invoice**; Invoices list has a row for that customer with total `money(8000)`.
  - `payments.spec`: `payment list links invoice and customer` — paid invoice via API (total 3000); Payments list row shows the customer name and `money(3000)`; `rowMenu` → **Show** → page shows the invoice number and `money(3000)`.

- [ ] **Step 2: Run** — Expected: 2 passed.
- [ ] **Step 3: Verify can fail** — expect `money(9000)` on the converted invoice; Expected: 1 failed. Revert.
- [ ] **Step 4: Commit** — `test(e2e): quotes and payments`

---

### Task 9: Expenses

**Files:**
- Create: `e2e/tests/expenses.spec.js`

- [ ] **Step 1: Write the tests**
  - `expenses default to the current month` (Review Focus #4) — compute the expected month in the browser's local time, the same clock the app uses: `page.evaluate(() => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); })`; assert the month picker's value (its `input` value, formatted `YYYY-MM`) equals it. Never hard-code a month.
  - `log an expense (admin and mechanic)` — two named tests; read the header total; **Log Expense** with today's date, Amount `1500`, Category **Parts**, Description `uniq('Brake pads')`; row appears; header total equals the previous total + 1500, rendered with `money()`.
  - `month filter` — expense via API dated `2024-02-10`, amount 777 (no other test uses Feb 2024); with the current month selected its description is absent; pick **Feb 2024** → the row is present and the header total is `money(777)`.
  - `category filter` — two expenses via API in `2024-03` (Parts 100, Tools 250); select **Mar 2024** and **Tools** → only the Tools row; total `money(250)`.
  - `mechanic cannot delete an expense` — row menu has no **Delete**.
  - `mechanic cannot edit an expense` — **`test.fail()`** (spec gap §5): row menu has no **Edit**.

- [ ] **Step 2: Run** — Expected: all pass (one as expected failure).
- [ ] **Step 3: Verify can fail** — expect Tools total `money(251)`; Expected: 1 failed. Revert.
- [ ] **Step 4: Commit** — `test(e2e): expenses filters and permissions`

---

### Task 10: Staff and settings

**Files:**
- Create: `e2e/tests/staff.spec.js`, `e2e/tests/settings.spec.js`

- [ ] **Step 1: Write the tests**
  - `staff.spec`: `admin adds and edits a staff member` — **Add new**: Name `uniq('Trainee')`, Role `Trainee`, Monthly Salary `45000`, Start Date today; row shows `money(45000)` (or the column's format); Edit salary → `50000`; row updated. `admin can deactivate a staff member` — **`test.fail()`** (spec gap §6): Edit form has an Active/Enabled toggle. (Mechanic access is covered in Task 4.)
  - `settings.spec`: `company details appear on the printed bill` — Settings → Company: change phone to `0712223333`, save; print any invoice (API) → popup contains `0712223333`; **restore** the original phone `0767419125` in a `finally`/`afterEach` via the UI or `api.patch('setting/updateBySettingKey/company_phone', { settingValue: '0767419125' })`. `admin adds a tax and a payment mode` — Taxes **Add new** `uniq('VAT')` 0 → row present; Payments Mode **Add new** `uniq('Card')` → row present.

- [ ] **Step 2: Run** — Expected: all pass (one expected failure).
- [ ] **Step 3: Verify can fail** — expect phone `0700000000`; Expected: 1 failed. Revert.
- [ ] **Step 4: Commit** — `test(e2e): staff and settings`

---

### Task 11: P&L dashboard

**Files:**
- Create: `e2e/tests/dashboard.spec.js`

- [ ] **Step 1: Write the tests** — `beforeAll` via API: customer; invoice dated `2024-01-15`, `status: 'paid'`, items total **100,000** (auto-records a 100,000 payment dated 2024-01-15); expenses dated 2024-01: Parts **20,000**, Salary **30,000**. Expected for 2024-01: revenue `money(100000)`, expenses `money(50000)`, net `money(50000)`, mechanic `money(25000)`, each partner `money(12500)`.
  - `admin sees January 2024 totals and split` — pick month **Jan 2024** in the Monthly P&L picker; Total Revenue / Total Expenses / Net Profit / Mechanic's Share (50%) / Partner 1 Share (25%) / Partner 2 Share (25%) show the values above.
  - `mechanic sees the same split` — same assertions on `mechanicPage`.
  - `six-month table ends at the selected month` — table rows' Month column = `2023-08` … `2024-01`; the `2024-01` row shows the three values.
  - `existing summary cards are still shown` — Invoices, Quote, Paid and Unpaid summary cards (visible titles from `DashboardModule/index.jsx`) are visible.

- [ ] **Step 2: Run** — Expected: 4 passed.
- [ ] **Step 3: Verify can fail** — expect mechanic `money(25001)`; Expected: 1 failed. Revert.
- [ ] **Step 4: Commit** — `test(e2e): P&L dashboard`

---

### Task 11b: Job cards (added 2026-12-19, after `feature/job-cards`)

**Files:** Create `e2e/tests/jobs.spec.js`, `e2e/tests/vendor-bills.spec.js`; extend `print.spec.js`, `dashboard.spec.js`.

The working scratch version of this flow (`ui-jobs.js`, 10 checks) is described in the manifest #15 verification; port it.
- `jobs.spec`: mechanic opens a job (customer → only their vehicles, quick-add vehicle, mileage, complaint); adds/edits/removes services; status actions (waiting parts ⇄ open, completed → re-open, cancel refused while parts exist); Create bill → lands on the bill with services then parts; double click creates one bill; billed job is read-only with **View bill**; editing the job's bill in the invoice form keeps `partsTotal` (check via API); Vehicles → **Jobs** shows history.
- `vendor-bills.spec`: Unsettled default with total owed and per-shop tags; settle (mechanic); un-settle and delete only for admin; **Customer paid** tag after the job bill is paid; date-range and shop filters.
- `print.spec`: job bill shows Job No., Mileage, Complaint, Services/Parts sections with subtotals.
- `dashboard.spec`: a paid job bill (services 4,500 + parts 12,500) adds LKR 4,500.00 to revenue, not 17,000.

Note: the login validator rejects `.test` emails — use `@example.com` for seeded users (Global Constraints say `@e2e.test`; change them).

---

### Task 12: Full-suite run, docs and manifest

**Files:**
- Create: `e2e/README.md`
- Modify: `docs/superpowers/pending-items-manifest.md` (add rows #13 spec gaps, #14 UI automation)
- Modify: `docs/superpowers/specs/2026-12-17-playwright-e2e-design.md` (Status: Implemented; note Staff `enabled` already exists in the model, so the §6 gap is UI-only)

- [ ] **Step 1: Full run ×3** — `npm test` three times consecutively. Expected: every run passes, with exactly 3 expected failures (print mechanic name, mechanic edits expense, staff deactivate) and no others and 0 flaky. Record total time.
- [ ] **Step 2: Write `e2e/README.md`** — the four commands from the design §8, the safety guarantees (one line each), how to read a failure (report → trace), and what `test.fail()` markers mean and when to remove them.
- [ ] **Step 3: Update manifest** — #13 `Spec gaps found 2026-12-17` (three items, ⬜, each naming its `test.fail()` test); #14 `UI automation (Playwright)` ✅ with test count, run time and the verification log.
- [ ] **Step 4: Commit** — `test(e2e): docs, manifest, full-suite verification`
