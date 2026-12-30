# Playwright E2E Against the Deployed App — Design

**Date:** 2026-12-30
**Status:** Draft, for owner review
**Supersedes:** `2026-12-17-playwright-e2e-design.md` (local throwaway stack, never started). That design forbade touching the live database; this one runs against the deployed test site on purpose.

---

## 1. Intent

Click through the deployed app (`https://shelby-crm.vercel.app`) the way the admin and the mechanic use it, and check every feature end to end: screens, role restrictions, the money figures, printing. This is the check that the Vercel deployment really works, not just the code.

There is only one database (Atlas, the one the deployed backend uses). The suite must leave it exactly as it found it.

## 2. Goals, non-goals, anti-goals

**Goals**
- One command: `cd e2e && npm test`.
- Cover every feature in §7 for both roles.
- **Clear the database after every run** (pass, fail or crash), back to the baseline in §5.
- Small data footprint: one shared set of records per run, plus only what each test is testing. No bulk seeding, no data piling up across runs.
- On failure: screenshot, video and trace in the HTML report.

**Non-goals (this version)**
- CI. Running in parallel. Cross-browser (Chromium only). Visual regression.
- Testing the local dev servers. The backend's own 118 tests stay as they are.

**Anti-goals: the suite is a failure if**
- It deletes or changes anything a real person entered. (§6 refuses to run if it finds any.)
- It changes the `admin` password or locks the admin out.
- It leaves test data behind after a run, including after a crash or Ctrl-C.
- It is flaky: results that depend on test order, timing or today's date.

## 3. Constraints

- **Target:** frontend `https://shelby-crm.vercel.app`, backend `https://shelby-backend-mu.vercel.app`. Both URLs are configurable.
- **Vercel cold starts and Atlas round trips** make the first request after a pause take several seconds. Timeouts must allow for that.
- **The suite needs direct access to the database** to clear it, using the same connection string the deployed backend uses. It lives in `e2e/.env`, which is git-ignored. Nothing secret is committed.
- **The `admin` password** comes from `e2e/.env` (`E2E_ADMIN_PASSWORD`) and is never hard-coded.
- **The UI is Ant Design with no `data-testid`s.** Use roles, labels and visible text. Add a `data-testid` to the app only where those can't work, and list each one in the plan.
- **One worker, in order.** The database is shared, and bill/quotation numbers are sequential.
- **Node 20.**

## 4. Approaches considered

| | Approach | Trade-off | |
|---|---|---|---|
| A | **Wipe back to a baseline.** Snapshot the baseline (admin, 2 payment methods, settings, taxes) at the start, delete everything else at the end, restore the snapshot | Simple and complete; the end state is always the same. Only safe while the DB holds no real data, so a preflight check enforces that | **Chosen** (what the owner asked for in version 1) |
| B | Delete only what this run created, tracked by ID | Could run beside real data. But every create path (UI and API) must be tracked, and anything missed leaks; settings and counter changes still need a snapshot | Later version, once the garage uses the DB for real |
| C | A separate `shelby-e2e` database for a second backend deployment | Fully isolated. Needs a second Vercel project and keeping its env in sync | Rejected for now: owner wants one DB instance |

## 5. The baseline (what survives a run)

| Collection | Kept |
|---|---|
| `admins` / `adminpasswords` | Only the user with email `admin`, and its password record. The admin document is snapshotted and restored, so profile edits made by tests are undone |
| `paymentmodes` | "Pay by cash" (default) and "Pay by bank transfer", restored to their snapshotted fields. Others deleted |
| `taxes` | Snapshot restored. Taxes added by tests are deleted |
| `settings` | Every setting restored to its snapshotted value. This also puts back the bill/quotation/payment number counters, so the next run numbers from the same place |
| Everything else (`clients`, `vehicles`, `jobs`, `vendorbills`, `invoices`, `quotes`, `payments`, `expenses`, `staffs`, and `upload ` (with a trailing space, from the model name `'Upload '`)) | **Emptied.** Hard delete, including soft-deleted rows |
| Any other collection | **The preflight refuses to run.** A collection the suite doesn't know about (for example from a new model) must be added to one of the two lists first, so it is never skipped by the wipe |

## 6. Run lifecycle and safety

```
npm test
 └─ globalSetup
     1. Connect to E2E_DATABASE. Check it is the deployed backend's DB: the `admin` user exists, and so do the 2 payment methods.
     2. If a crash marker exists (previous run died): restore from e2e/.state/baseline.json, then continue.
     3. PREFLIGHT: every "emptied" collection must be empty, and `admin` must be the only user.
        Every collection in the DB must be in one of the §5 lists.
        Otherwise stop: "Database has 12 customers, 3 jobs… This suite wipes the database. Refusing to run."
     4. Snapshot the baseline to e2e/.state/baseline.json and write the crash marker.
     5. Create the shared run data through the API (§8). Log in through the UI as admin and as the mechanic; save storageState.
 └─ tests (one worker, in file order)
 └─ globalTeardown (runs on pass and fail)
     6. Wipe back to the baseline (§5) and remove the crash marker.
     7. Verify: collection counts equal the baseline, and `admin` can still log in through the API.
 └─ `npm run clean`: does steps 6–7 by hand, for a run killed so hard that teardown never ran.
```

Ctrl-C triggers teardown too. A kill -9 leaves the marker, so the next run or `npm run clean` repairs it.

**Guards**
1. The preflight refuses to run against a database that holds real data. There is no override flag in version 1. Once the garage uses the DB for real, the suite needs approach B or C.
2. The wipe code only touches the collections listed in §5, by name.
3. Tests never change the admin password. Password tests use the mechanic account the run creates.
4. The baseline snapshot is written to disk before anything changes, so it survives a crash.

## 7. Coverage

`A` = admin, `M` = mechanic.

| File | Scenarios |
|---|---|
| `auth.spec` | A logs in with `admin`, and with ` Admin ` (spaces and capitals ignored); wrong password shows an error; the login form has no Remember me, no Forgot password, no pre-filled or placeholder values; M logs in; a disabled user is refused; logout returns to login; a page that needs a login redirects to login when signed out |
| `shell.spec` | Tab title is not IDURAR; the favicon is the wrench SVG; A's header menu has Profile and App settings; M's doesn't; no profile photo upload anywhere; no Download buttons or menu items anywhere (lists, read pages) |
| `roles.spec` | M's sidebar has only the mechanic items; M visiting `/users`, `/staff`, `/settings`, `/payment/mode`, `/taxes`, `/profile` is sent to the dashboard; A sees every item |
| `users.spec` | A adds a user (who can log in), changes the role, resets the password (the new one works, the old one doesn't), disables the user (their open session is sent back to login); A can't demote or disable themselves |
| `profile.spec` | A edits their name; the header shows it (teardown restores it). Labelled "Username or email" |
| `customers.spec` | A and M create, edit and search; search with regex characters (`a+b(`) gives no error |
| `vehicles.spec` | Create a vehicle for a customer; the list shows plate, make and model; the row's Jobs action opens that vehicle's jobs |
| `jobs.spec` | **Open job:** type in customer search (regression: no 500 / ObjectId error), choose the customer, only their vehicles are offered, quick-add a vehicle. **Services:** add, edit, remove; totals update. **Status:** open → waiting parts → completed → re-open; cancel. **Outside parts:** add and edit parts from 2 shops (one with 2 parts, `abc motors` and `ABC Motors ` grouped together); total row per shop shows count, total and amount owed; single-part shop has no total row; Settle one part; **Settle all** for a shop → "All settled"; Un-settle and Remove part are admin-only. **Bill:** Create bill is refused with no services; with services it creates a bill holding the services only (parts not billed); a billed job is locked |
| `vendor-bills.spec` | Unsettled / Settled / All filters; per-shop unsettled summary; header total; rows link to their job |
| `invoices.spec` | List shows the full bill number, coloured status tags, no Payment column, no old Record Payment page. Create a bill from the form: customer search, vehicle saved. **Record payment:** paid in full; custom part payment → partially paid; over-payment refused with a message. M can't edit a paid bill; A can |
| `print.spec` | **Print Bill** opens the bill: shop name and logo, bill number and date, customer, vehicle, services, totals, payment status. **Print Quotation:** "Quotation #n/year" title, Prepared For, Valid until, no status. A print URL without a token is refused |
| `quotes.spec` | Labelled "Quotation" in the menu, list title and buttons (never "Proforma Invoice"); create, edit, convert to a bill (if the UI offers it) |
| `payments.spec` | List shows payments with bill and customer; open one; edit the reference. Payment modes (A): exactly the 2 defaults to start; add one (teardown removes it) |
| `expenses.spec` | A and M log expenses; month and category filters; the header total equals the filtered rows; M has no Delete |
| `staff.spec` | A adds staff with a salary and edits it |
| `dashboard.spec` | For a fixed past month (2024-01, with payments and expenses created there through the API): revenue, expenses, net profit, the mechanic 50% / partner 25% / partner 25% split, the last-6-months rows; A and M both see them |
| `settings.spec` | A edits the company details and they show on the printed bill (teardown restores them); A adds a tax (teardown removes it) |
| `teardown.spec` (runs last, in globalTeardown's verify) | After the wipe: counts equal the baseline; `admin` can log in; bill numbering starts from the same place as before the run |

If a test shows the app doesn't do what this table says, the test is written for the **intended** behaviour and marked `test.fail()` with a note. It goes on the list in the plan's final report, so nothing gets quietly encoded as correct.

## 8. Test data

**Shared, created once per run** in globalSetup through the API:
- A mechanic user `e2e-mechanic` with a password generated per run.
- A customer "E2E Customer" with one vehicle "E2E-0001".

**Per test:** only the record under test. Names start with `E2E` so a person browsing the site mid-run can tell them apart. Roughly 60–100 documents per run, all removed at teardown.

**Dates:** the dashboard uses 2024-01 so its totals don't depend on today. Everything else uses today.

## 9. Running it

```bash
cd e2e && npm install && npx playwright install chromium   # once
cp .env.example .env                                       # fill in E2E_DATABASE, E2E_ADMIN_PASSWORD
npm test          # whole suite, headless; clears the DB afterwards
npm run test:ui   # step through in Playwright's UI mode
npm run report    # last HTML report
npm run clean     # wipe back to the baseline by hand
```

Config: `workers: 1`; `retries: 1`, because of the network (any test that only passes on retry shows as "flaky" in the report and gets looked at); `trace`/`video` retained on failure; action timeout 15 s, navigation 30 s, test 90 s. A warm-up request to the backend runs before the first test, so the cold start doesn't land on a test.

## 10. Calls I made (owner to check)

- Wipe to a baseline (approach A), with a preflight that **refuses to run if the DB has any real data**. Without that, one run after the garage starts using the site would delete their records.
- Direct database access from the test machine for the wipe, because the API can only soft-delete and can't restore settings.
- A separate `e2e/` package, so the app's dependencies don't change.
- Preconditions through the API, the behaviour under test through the UI.
- `retries: 1` (the old design had 0) because this runs over the internet.

## 11. Left to the builder

- Exact selectors per screen.
- Which `data-testid`s are unavoidable (listed in the plan as they come up).
- Whether quotes have a convert-to-bill action in this UI; if not, that row is dropped.
