# Playwright E2E Against the Deployed App — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Playwright suite in `e2e/` that drives `https://shelby-crm.vercel.app` as admin and mechanic, covers every feature, and wipes the single Atlas DB back to its baseline after every run.

**Architecture:** globalSetup runs the preflight, snapshots the baseline, creates the shared data and logs in both roles. The specs run in order on one worker. globalTeardown wipes and restores the baseline. The DB code (`lib/db.js`) is proven against a local throwaway mongod **before** it ever touches Atlas.

**Tech Stack:** `@playwright/test`, `mongodb` (driver only), `dotenv`, `bcryptjs` (to hash the mechanic's password, as the backend does). Node 20.

**Spec:** `docs/superpowers/specs/2026-12-30-e2e-deployed-design.md`

## Global Constraints

- `workers: 1`, `fullyParallel: false`, `retries: 1`; timeouts: action 15 s, navigation 30 s, expect 15 s, test 90 s.
- Never change the `admin` user's password. Never hard-code it: `process.env.E2E_ADMIN_PASSWORD`.
- `e2e/.env`, `e2e/.state/`, `e2e/.auth/`, `test-results/`, `playwright-report/` are git-ignored.
- The wipe touches only the collections named in spec §5, by name.
- Test record names start with `E2E`.
- Selectors: `getByRole` / `getByLabel` / `getByText`. Every `data-testid` added to the app is listed in the task that adds it.
- **No step in Tasks 1–2 connects to Atlas.** The first Atlas contact is Task 3, step 4, after the wipe code is proven locally.

## Review Focus

1. **A crash mid-run:** the marker plus `baseline.json` must let the next run, or `npm run clean`, restore everything. Pinned by a Task 2 test.
2. **Real data appears:** the preflight must refuse, and must not wipe. Pinned by a Task 2 test.
6. **A new model added later:** its collection would survive the wipe. Pinned by Task 2, step 4b, and by the preflight's unknown-collection check.
3. **Settings counters:** after a run, the next bill gets the same number it would have before. Pinned by Task 2, and by Task 11's verify.
4. **Soft-deleted rows** (`removed: true`) must be hard-deleted too, or the preflight fails on the next run. Pinned by Task 2.
5. **Cold start on the first test:** the warm-up request in globalSetup. Checked in Task 3.

---

### Task 1: Scaffold the `e2e/` package

**Files:**
- Create: `e2e/package.json`, `e2e/playwright.config.js`, `e2e/.env.example`, `e2e/.gitignore`, `e2e/.nvmrc` (`20.9.0`)

- [ ] **Step 1:** `package.json` scripts: `test` → `playwright test`, `test:ui` → `playwright test --ui`, `report` → `playwright show-report`, `clean` → `node scripts/clean.js`, `test:db` → `node --test lib/*.test.js`. Pin exact versions of `@playwright/test`, `mongodb`, `dotenv` and `bcryptjs` (each at least 2 weeks old).
- [ ] **Step 2:** `.env.example`, with placeholder values only:
  `E2E_BASE_URL=https://shelby-crm.vercel.app`, `E2E_API_URL=https://shelby-backend-mu.vercel.app/api/`, `E2E_DATABASE=`, `E2E_ADMIN_USER=admin`, `E2E_ADMIN_PASSWORD=`.
- [ ] **Step 3:** `playwright.config.js` with the Global Constraints settings, `globalSetup: './global-setup.js'`, `globalTeardown: './global-teardown.js'`, `use.baseURL` from the env, `trace/video/screenshot` retained on failure, and the HTML reporter. Load `.env` with dotenv. Throw a clear error if `E2E_DATABASE` or `E2E_ADMIN_PASSWORD` is empty.
- [ ] **Step 4:** Run `npm install && npx playwright install chromium`, then `npx playwright test --list`.
  Expected: "no tests found", with no config errors.
- [ ] **Step 5:** Commit `chore(e2e): scaffold Playwright package`. Check that `git status` doesn't list `e2e/.env`.

### Task 2: `lib/db.js`, proven on a throwaway local DB

**Files:**
- Create: `e2e/lib/db.js`, `e2e/lib/db.test.js`

**Interfaces (produces):**
- `BASELINE_COLLECTIONS = ['admins','adminpasswords','paymentmodes','taxes','settings']`
- `WIPED_COLLECTIONS = ['clients','vehicles','jobs','vendorbills','invoices','quotes','payments','expenses','staffs','upload ']`: the real Mongoose collection names, checked 2026-12-30 (`'upload '` has a trailing space because the model is named `'Upload '`)
- `async preflight(db) → { ok: boolean, problems: string[] }`
- `async snapshot(db) → Baseline` (plain JSON, written to `.state/baseline.json` by the caller)
- `async wipeToBaseline(db, baseline) → void`
- `async verifyBaseline(db, baseline) → { ok, problems }`
- `MARKER = { _id: 'e2e-run-in-progress' }`, stored in collection `e2e_marker`. `setMarker(db)`, `clearMarker(db)`, `hasMarker(db)`.

Tests run with `TEST_DATABASE=mongodb://127.0.0.1:27099` (the throwaway mongod the backend tests already use). A helper refuses any host other than `127.0.0.1`.

- [ ] **Step 1: Write the failing tests** in `db.test.js` (`node:test`). Each test seeds a baseline: an `admin` user plus a password record, the 2 payment modes, 1 tax, and 3 settings including `last_invoice_number: 0`.
  - `preflight passes on a bare baseline` → `ok === true`
  - `preflight refuses when a customer exists` → `ok === false`, and `problems[0]` matches `/1 clients/`; the customer is still there afterwards
  - `preflight refuses a second user` → `/users other than admin/`
  - `preflight refuses an unknown collection` → a doc in `mystery` gives `/unknown collection mystery/`
  - `preflight counts soft-deleted rows as data` → a client with `removed: true` makes it refuse
  - `wipe removes test data and restores the baseline`: after snapshotting, add 1 doc to every `WIPED_COLLECTIONS` entry, a second admin, a 3rd payment mode, a 2nd tax, change the admin's name, set `last_invoice_number` to 5 and make "Pay by bank transfer" the default. After the wipe: every wiped collection is empty, the counts equal the baseline, the admin's name is restored, `last_invoice_number === 0`, and "Pay by cash" is the default.
  - `wipe never touches a collection outside the two lists`: an `other` collection keeps its doc (and the `e2e_marker` collection is handled only by the marker helpers)
  - `crash recovery`: snapshot, set the marker, add data, then (as a new run) `hasMarker` is true → wipe from the saved baseline → the preflight passes
  - `verifyBaseline reports a leftover doc`
- [ ] **Step 2:** Run `npm run test:db`. Expected: FAIL (`db.js` has no exports).
- [ ] **Step 3: Implement `db.js`.** `snapshot` reads every document of the `BASELINE_COLLECTIONS`, keeping only `admin`'s rows in `admins` and `adminpasswords`. `wipeToBaseline` runs `deleteMany({})` on each wiped collection, deletes baseline-collection docs whose `_id` isn't in the snapshot, then `replaceOne({_id}, doc, {upsert: true})` for each snapshot doc. It uses the driver's EJSON to keep ObjectIds and Dates intact through the JSON file.
- [ ] **Step 4:** Run `npm run test:db`. Expected: PASS for all 9.
- [ ] **Step 4b:** Pin the names: a test loads the backend's models (`../backend/src/models/**`) and asserts that the set of their collection names equals `BASELINE_COLLECTIONS ∪ WIPED_COLLECTIONS`, so a new model fails this test until it's listed.
- [ ] **Step 5:** Commit `feat(e2e): baseline snapshot, preflight and wipe (tested on a local DB)`.

### Task 3: Global setup/teardown, `clean`, API helper, first contact with the deployed site

**Files:**
- Create: `e2e/global-setup.js`, `e2e/global-teardown.js`, `e2e/scripts/clean.js`, `e2e/lib/api.js`, `e2e/lib/run.js` (shared run data, read from `.state/run.json`), `e2e/fixtures.js`, `e2e/tests/smoke.spec.js`

**Interfaces (produces):**
- `api.js`: `async login(user, password) → token`; `api(token).post(entity, body)`, `.get(path)`, `.patch(path, body)`. They wrap `fetch(E2E_API_URL + …)` with the `Authorization: Bearer` header, and throw on `success: false`.
- `run.js`: `getRun() → { mechanic: { email, password }, customer: { _id, name }, vehicle: { _id, plate } }`
- `fixtures.js`: `test` extended with `adminPage` and `mechanicPage` (pages using `.auth/admin.json` and `.auth/mechanic.json`) and `adminApi`; re-exports `expect`.

- [ ] **Step 1:** `global-setup.js` follows spec §6, steps 1–5 in order: crash-marker recovery, preflight (throws with the problems list), snapshot to `.state/baseline.json`, set the marker. Then the warm-up: `GET E2E_API_URL`, retried until it answers (cold start), up to 60 s. Then create the mechanic **directly in the DB** with a random password: a bcrypt hash plus salt, exactly as `AdminPassword.generateHash` does. Then create the customer and vehicle through the API, log in both roles through the real login form, and save their `storageState`.
- [ ] **Step 2:** `global-teardown.js` runs `wipeToBaseline` from the saved file, `verifyBaseline`, an admin API login, then clears the marker. It throws, so the run is marked failed, if verification fails. `scripts/clean.js` does the same by hand.
- [ ] **Step 3:** `tests/smoke.spec.js`: the admin's dashboard loads, and the mechanic's dashboard loads.
- [ ] **Step 4: First run against the deployed site.** Run `npm test`.
  Expected: 2 passed; teardown logs `baseline verified`; afterwards `npm run clean` reports nothing to do. **Before this step, ask the owner to confirm that the deployed site holds no data they want to keep.**
- [ ] **Step 5:** Commit `feat(e2e): run lifecycle against the deployed site`.

### Task 4: `auth.spec`, `shell.spec`, `roles.spec`

Test names and assertions follow the spec §7 rows exactly. Notes:
- auth: a wrong password shows the backend message on screen. A disabled user is created in the DB by the test, the same way as the mechanic.
- shell: the favicon is `page.locator('link[rel=icon]')` with `href` `/favicon.svg`, and fetching it returns `image/svg+xml`. "No downloads" checks every list page and read page for `/download/i` buttons and menu items.
- roles: a loop over the 6 admin-only paths; for each, M ends up at `/`.
- [ ] Write the specs, run `npx playwright test tests/auth.spec.js tests/shell.spec.js tests/roles.spec.js`, read the output (expected: all pass, or any `test.fail()` explained), then commit.

### Task 5: `users.spec`, `profile.spec`

- users: work on a user the test creates (`E2E User …`), never on `admin` or the shared mechanic. For "disabling ends the session", log the user in, in a second context, then disable them as A. Their next navigation lands on `/login`.
- profile: change the name to `E2E Admin`, check the header, change it back in `afterAll` (teardown restores it anyway).
- [ ] Write, run, commit.

### Task 6: `customers.spec`, `vehicles.spec`

- [ ] Write, run, commit. Include the search for `a+b(` and assert there's no error notification.

### Task 7: `jobs.spec`

The largest file; split it if it grows past about 12 tests (`jobs-parts.spec`). Include the **typed customer search regression**: type `E2E` into the open-job customer field and assert no request returns status ≥ 500 (`page.on('response')`). Per-shop totals: parts from `abc motors` and `ABC Motors ` → one total row "Total for abc motors (2 parts)"; Settle all → the row shows "All settled" and both parts show Settled.
- [ ] Write, run, commit.

### Task 8: `vendor-bills.spec`, `invoices.spec`

Payments use the "Record payment" modal. Over-payment: a custom amount above the balance is blocked by the field's max, and the API returns the message (also check via `adminApi`).
- [ ] Write, run, commit.

### Task 9: `print.spec`, `quotes.spec`, `payments.spec`

Print opens a popup: `const [popup] = await Promise.all([page.waitForEvent('popup'), click])`, then assert on the popup's text. Tokenless print: `request.get(E2E_API_URL + 'invoice/print/' + id)` returns 401. Quotes: assert the text "Proforma" appears nowhere on the quote pages.
- [ ] Write, run, commit.

### Task 10: `expenses.spec`, `staff.spec`, `dashboard.spec`, `settings.spec`

Dashboard data for 2024-01 is created through `adminApi` in `beforeAll`: one paid bill with services, plus expenses. The expected figures are computed in the test from those inputs, not copied from the screen.
- [ ] Write, run, commit.

### Task 11: Full run, teardown check, README

- [ ] **Step 1:** `tests/zz-counters.spec.js` (runs last) records the next bill number the API would give. After the run, `clean.js --check` verifies that the counter settings equal the baseline.
- [ ] **Step 2:** Run `npm test` twice in a row. Expected: both green (or only `test.fail()`s), the second run's preflight passes (proves the first run's teardown worked), and both teardowns log `baseline verified`.
- [ ] **Step 3:** Add `e2e/README.md` with the commands from spec §9 and the warning: **this suite wipes the database; it refuses to run once real data exists.**
- [ ] **Step 4:** Commit. Final report: every `test.fail()` with its reason, every `data-testid` added, and any test that was flaky (passed on retry).
