# Playwright UI Automation — Design

**Date:** 2026-12-17
**Branch:** `fix/pending-items` (tests land here, then go to `master` with it)
**Status:** Approved 2026-12-17

---

## 1. Intent

Drive the real app in a browser, the way the partners and the mechanic use it, and check every area of the garage spec (`2026-06-02-garage-crm-design.md`) end to end: screens, role restrictions, and the money figures they produce.

Today there are 44 backend tests (logic + controllers) and **no UI tests**. Nothing checks what a mechanic actually sees, whether buttons are hidden, or whether a bill created on screen shows up correctly in Payments and the P&L.

## 2. Goals, non-goals, anti-goals

**Goals**
- One command runs the whole suite locally: `cd e2e && npm test`.
- Cover every spec area for both roles (coverage matrix, §7).
- Deterministic: same result every run, no dependence on existing data or the current date.
- On failure: screenshot, video and Playwright trace, viewable in the HTML report.

**Non-goals (this phase)**
- Running in GitHub Actions. Designed so it can be added later (§9) without changes.
- Visual/pixel regression, performance, cross-browser. Chromium only.
- Replacing the backend tests — those stay and keep covering edge cases cheaply.

**Anti-goals — the suite is a failure if:**
- It ever reads or writes the **Atlas** database.
- It needs manual setup steps (starting mongod, seeding) before each run.
- It's flaky — tests that pass or fail depending on order, timing, or the day of the month.

## 3. Constraints

- **Node 20.9.0** (`.nvmrc`). The backend crashes on Node 26.
- **Real dev servers may be running** on 8888 (backend) and 3000 (frontend), connected to Atlas. The suite must use other ports and must never reuse them.
- Backend reads `DATABASE` and `PORT` from the environment first (dotenv doesn't override), so it can be pointed at a test DB without touching `backend/.env`.
- Frontend picks its backend from `VITE_DEV_REMOTE=remote` + `VITE_BACKEND_SERVER` (`frontend/src/config/serverApiConfig.js`).
- The UI is Ant Design with **no `data-testid` attributes**. Selectors must use roles, labels and visible text; add a `data-testid` only where those can't work (e.g. the per-row "…" action menu).
- Login state lives in `localStorage['auth']`, so Playwright `storageState` can reuse a login across tests.

## 4. Approaches considered

| | Approach | Trade-off | |
|---|---|---|---|
| A | **Self-contained stack** — Playwright starts its own throwaway MongoDB (`mongodb-memory-server`), backend and frontend on dedicated ports; a setup step seeds data and logs in each role | Slower first run (downloads a ~100 MB MongoDB binary once); everything else automatic, and portable to CI | **Chosen** |
| B | Require the local Homebrew `mongod` | No download, but a manual start step and doesn't work on another machine or CI | Rejected — breaks the "no manual setup" anti-goal |
| C | Run against the already-running dev servers | Zero setup | Rejected — those are connected to Atlas |

Within A, **test data is seeded straight into the database** (not clicked through the UI) except for the flows under test. Clicking through setup for every test would be slow and make unrelated tests fail when one screen breaks.

## 5. Architecture

```
e2e/                          # new top-level folder, own package.json (keeps app deps untouched)
  package.json                # @playwright/test, mongodb-memory-server, mongoose, bcryptjs
  playwright.config.js
  .nvmrc                      # 20.9.0
  scripts/test-db.js          # starts mongodb-memory-server on 127.0.0.1:27199, stays running
  fixtures/
    seed.js                   # wipes + seeds the test DB (refuses unless host is 127.0.0.1)
    api.js                    # helper: create records via the HTTP API as admin, for test setup
    test.js                   # extends Playwright `test` with adminPage / mechanicPage / api fixtures
  tests/
    setup/auth.setup.js       # seeds DB, logs in admin + mechanic via the UI, saves storageState
    auth.spec.js  users.spec.js  roles.spec.js  customers.spec.js  vehicles.spec.js
    invoices.spec.js  print.spec.js  quotes.spec.js  payments.spec.js
    expenses.spec.js  staff.spec.js  dashboard.spec.js  settings.spec.js
frontend/.env.e2e             # VITE_DEV_REMOTE=remote, VITE_BACKEND_SERVER=http://localhost:8899/,
                              # VITE_FILE_BASE_URL=http://localhost:8899/  (frontend/.env points this at 8888)
```

"Print Bill" opens `${API_BASE_URL}invoice/print/:id?token=…` in a new tab (`ReadInvoiceModule`), so it follows `VITE_BACKEND_SERVER` and needs no special handling; the test waits for the `popup` page.

**`playwright.config.js` — `webServer` (started in order, all `reuseExistingServer: false`):**

| # | Process | Port | Env |
|---|---|---|---|
| 1 | `node scripts/test-db.js` | 27199 | — |
| 2 | backend `node src/server.js` | 8899 | `DATABASE=mongodb://127.0.0.1:27199/shelby-e2e`, `PORT=8899`, `JWT_SECRET=e2e-only` |
| 3 | frontend `vite --mode e2e --port 3100 --strictPort` | 3100 | uses `frontend/.env.e2e` |

`--strictPort` and `reuseExistingServer: false` make a port clash fail loudly instead of silently attaching to the wrong server.

**Projects:**
- `setup` — `auth.setup.js`: run `seed.js`, then log in through the real login form as admin and as mechanic, save `.auth/admin.json` and `.auth/mechanic.json`.
- `chromium` — all specs, `dependencies: ['setup']`.

**Safety guards — the suite must never reach Atlas:**
1. `seed.js` asserts the connection host is `127.0.0.1`/`localhost` and the database name is `shelby-e2e`; otherwise throws `Refusing to seed a non-test database`.
2. The backend is started with an explicit `DATABASE` env var pointing at the test DB (env wins over `backend/.env`).
3. Every browser context blocks requests to the dev backend: `context.route('http://localhost:8888/**', r => r.abort())`. If `.env.e2e` ever failed to load and the app fell back to 8888, tests fail instead of writing to live data.
4. The `setup` project checks one API call went to `:8899` before any spec runs.

## 6. Test data

**Seeded once per run** (`seed.js`, mirrors `npm run setup` without the demo password):
- Default settings from `backend/src/setup/defaultSettings/*.json`, plus Shelby company details + LKR (same values as the two migrations).
- Tax 0%, default payment mode.
- Users: `admin@e2e.test` (admin), `partner@e2e.test` (admin), `mechanic@e2e.test` (mechanic), `disabled@e2e.test` (mechanic, disabled).

**Per test:** each test creates the records it needs with unique names (`E2E Customer 7f3a`), so tests don't depend on each other. The API helper is used for preconditions; the UI is used for the behaviour under test.

**Determinism for money figures:** the P&L test seeds its payments and expenses in a fixed past month (**2024-01**) via the API and selects that month in the picker, so other tests (which create records "today") can't change its totals.

**Run mode:** `workers: 1` to start with (shared DB, small suite). Revisit only if the run takes over ~5 minutes.

## 7. Coverage matrix

`A` = admin, `M` = mechanic. **⚠ gap** = spec requirement not yet implemented — written as `test.fail()` with a comment pointing at the manifest, so the suite stays green today and turns red (unexpected pass) the moment the gap is fixed, prompting removal of the marker.

| Spec | File | Scenarios |
|---|---|---|
| §2 | `auth.spec` | Valid login lands on dashboard (A, M); wrong password shows error; no sign-up link on login page; login form is not pre-filled; disabled user can't log in; logout returns to login |
| §2 | `users.spec` | A adds a mechanic, who can then log in; A changes role; A disables a user → that user's open session is sent back to login; A resets a password → new password works; A can't disable/demote self (controls hidden); demo-account warning appears when `admin@admin.com` is active (test creates that account via the API, then disables it and checks the warning goes); M has no Users menu and `/users` redirects |
| §2, §9 | `roles.spec` | M sidebar shows Dashboard/Customers/Vehicles/Invoices/Quotes/Payments/Expenses only; M direct URLs `/settings`, `/staff`, `/taxes`, `/payment/mode`, `/users` redirect to dashboard; A sees all items |
| §3.1 | `customers.spec` | A and M create, edit, search a customer |
| §3.1, §4.1 | `vehicles.spec` | Create vehicle for a customer; list shows plate/make/model |
| §4 | `invoices.spec` | Create invoice: pick customer → only that customer's vehicles offered; quick-add customer and vehicle from inside the form; line items compute subtotal/total; **no tax field visible**. Mark paid → Payments list shows one auto-recorded payment for the total. Record a partial payment → status *partially*. M: Edit/Delete hidden on a paid invoice, visible on a draft. A can edit a paid invoice |
| §8 | `print.spec` | "Print Bill" opens the bill: shop name, address, phone, invoice no + date, customer name + phone, vehicle make/model/year/plate, line items, subtotal + grand total, no tax line, payment status, notes. **⚠ gap:** mechanic name (createdBy) |
| — | `quotes.spec` | Create quote; convert to invoice |
| — | `payments.spec` | Payment list shows payments with invoice + customer; open a payment |
| §5 | `expenses.spec` | Log expense (A, M); defaults to current month; month filter; category filter; header total matches the filtered rows; total updates after add/delete; M has no Delete. **⚠ gap:** M cannot edit |
| §6 | `staff.spec` | A adds staff with salary; edits salary; M can't reach Staff. **⚠ gap:** deactivate |
| §7 | `dashboard.spec` | For 2024-01 seeded data: revenue, expenses, net profit, mechanic 50% / partner 25% / partner 25% in LKR; last-6-months table rows; both A and M see the split; existing summary cards still shown |
| §9 | `settings.spec` | A edits company details → reflected on the printed bill; A adds a tax and a payment mode; M can't reach either page |

## 8. Running it

```bash
cd e2e && nvm use && npm install && npx playwright install chromium   # once
npm test               # headless, whole suite
npm run test:ui        # Playwright UI mode, step through tests
npm run report         # open last HTML report (screenshots, video, trace on failure)
```

Config: `retries: 0` locally (flakiness should surface, not hide), `trace: 'retain-on-failure'`, `screenshot: 'only-on-failure'`, `video: 'retain-on-failure'`. `.auth/`, `test-results/`, `playwright-report/` git-ignored.

## 9. Later: CI (not in this phase)

The stack is self-contained, so a GitHub Actions job is: checkout → Node 20 → `npm ci` in `backend/`, `frontend/`, `e2e/` → `npx playwright install --with-deps chromium` → `npm test` → upload `playwright-report/` as an artifact. No secrets or Atlas access needed.

## 10. Calls made by the builder (owner to check)

- Separate `e2e/` package rather than adding Playwright to `frontend/`, so app dependencies don't change.
- `mongodb-memory-server` over the local Homebrew `mongod`, for zero manual setup.
- Spec gaps as `test.fail()` rather than fixing them first or skipping them.
- Seed via DB/API, test via UI.
- Chromium only; `workers: 1` initially.
- Minimal `data-testid` additions to the app only where role/label selectors aren't possible; each one listed in the plan.

## 11. Left to the builder

- Exact selectors per screen (prefer `getByRole`/`getByLabel`/`getByText`).
- How the print-bill tab is opened and asserted (new page vs. same tab), based on `ReadInvoiceModule` `handlePrint`.
- Splitting `invoices.spec` if it grows past ~10 tests.
