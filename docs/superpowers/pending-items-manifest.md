# Pending Items — Progress Manifest

**Branch:** `fix/pending-items`
**Started:** 2026-12-08
**Source:** Gap review of `docs/superpowers/specs/2026-06-02-garage-crm-design.md` against `master` @ `dba88dd1`

Status key: ⬜ Todo · 🔄 In progress · ✅ Done · ⚠️ Needs owner action · ⏸️ Backlog

| # | Item | Priority | Status | Notes |
|---|---|---|---|---|
| 1 | Remove `.env` from git and change its secrets | 🔴 Critical | ⚠️ | Untracked + ignored, `.env.example` added. **Owner:** change Atlas password + JWT secret; decide on purging git history |
| 2 | Stop mechanics editing sent/paid invoices | 🟠 High | ✅ | Server returns 403; Edit hidden in UI |
| 3 | Hide admin-only buttons from mechanics | 🟠 High | ✅ | Delete hidden for invoice/expense; Edit hidden on locked invoices |
| 4 | Protect `/taxes` and `/payment/mode` pages | 🟡 Medium | ✅ | Admin-only menu + route; server blocks writes |
| 5 | Expense list filters + monthly total | 🟡 Medium | ✅ | Month + category filters (default: current month), total in list header |
| 6 | Remove leftover `owner` role | 🟡 Medium | ⚠️ | Code done. **Owner:** run `npm run migrate:owner-role` against Atlas, then `owner` alias can be deleted |
| 7 | Add tests (money logic) | 🟡 Medium | ✅ | `npm test`: 25 unit + 19 integration (integration needs `TEST_DATABASE`) |
| 8 | Node version mismatch | 🟢 Low | ✅ | Backend **crashes** on Node 26; pinned 20.9.0 via `.nvmrc` — run `nvm use` |
| 9 | Speed up profit dashboard query | 🟢 Low | ✅ | 14 load-all queries → 2 `$bucket` aggregations; output identical |
| 10 | Repo clean-up | 🟢 Low | ✅ | Removed upstream marketing docs/assets, untracked `.DS_Store` |
| 11 | Future features (inventory, auto salary, email invoices) | ⚪ Backlog | ⏸️ | Out of scope per spec §10 |
| 12 | User management: close public sign-up, admin-only Users page | 🟠 High | ✅ | Sign-up removed; **Users** page (admin): add, edit role, enable/disable, reset password. **Owner:** deal with `admin@admin.com` |
| 13 | Spec gaps found 2026-12-17: mechanic can edit expenses (§5), mechanic name missing on printed bill (§8), staff deactivate not in UI (§6 — `Staff.enabled` exists, page doesn't show it) | 🟡 Medium | ⬜ | Not started. Playwright plan marks each as `test.fail()` |
| 14 | UI automation (Playwright) | 🟡 Medium | ⏸️ | Planned (`plans/2026-12-17-playwright-e2e.md`), paused for #15; follow-up specs for jobs added to that plan |
| 15 | Job cards & vendor credit bills | 🟠 High | ✅ | Branch `feature/job-cards`. Jobs, outside-part credit bills (settled/unsettled), one bill per job, P&L counts only services. See log |
| 16 | Page reload spun forever | 🔴 Critical | ✅ | Pre-existing bug found 2026-12-19, fixed on `feature/job-cards` (`36771b1c`) |

## Owner actions

1. **Change secrets (#1):** new MongoDB Atlas password → update `DATABASE` in `backend/.env`; generate a new `JWT_SECRET` (e.g. `openssl rand -hex 32`) — this logs everyone out. Optionally purge `backend/.env` from git history (`git filter-repo`) — rewrites history, needs a force-push.
2. **Run the role migration (#6)** after deploying: `cd backend && npm run migrate:owner-role`. Then the `owner` alias in `backend/src/utils/roles.js` and the `Admin.role` enum can be removed.
3. **Use Node 20 (#8):** `nvm use` in the repo (reads `.nvmrc`).
4. ~~Decide on #12~~ — decided: admin-managed accounts (see #12).
5. **Demo account (#12):** if `admin@admin.com` exists in Atlas, sign in as a real admin → **Users** → disable it (or reset its password). The Users page shows a warning while it's active. If it is your *only* admin, first create your own admin account, sign in as it, then disable the demo one.
6. **Create the real accounts (#12):** one admin per partner and a mechanic login, from **Users → Add user**.
7. **Recreate `backend/.env` (2026-12-19):** it was removed from the working tree at 21:40 when `master` was checked out (git replaced the ignored file with the old committed copy) and then fast-forwarded to `fix/pending-items` (which deletes it from git, so git deleted the file). Copy `backend/.env.example` to `backend/.env` and fill in the **new** Atlas URL and `JWT_SECRET`. Until then the dev backend can't start. Avoid checking out commits older than `e0a56e6a` with a live `.env` — git will overwrite it again.

## Verification — job cards (2026-12-19, `feature/job-cards`)

- `npm test` (backend, Node 20.9.0, `TEST_DATABASE` → throwaway local mongod): **97/97** (44 before + 53 new: invoice totals, job rules, jobs, vendor bills, billing incl. 3 concurrent "Create bill" → one bill, service share, P&L with job bills, printed bill).
- HTTP end-to-end (local server on :8899, throwaway DB, real logins): **20/20** — full mechanic flow; double "Create bill" → one bill; P&L grows by services only; Expenses unchanged; mechanic 403 on un-settle / delete job / delete part; admin can un-settle; no part changes after billing.
- Browser pass (Playwright, frontend :3100 → backend :8899, requests to :8888 blocked): **10/10** — open job, add service, add part, settle, mechanic permissions, complete → create bill, **editing the job's bill keeps partsTotal and line kinds**, billed job read-only, Vendor Bills, Vehicles → Jobs history. Printed bill screenshot checked.
- Frontend `npm run build` succeeds on Node 20.9.0.

## Verification (2026-12-08)

- `npm test` (backend): 44/44 pass on Node 20.9.0 with `TEST_DATABASE` set (local throwaway mongod); 25/25 unit, integration skipped, without it. Integration tests need Node 20 — `jsonwebtoken` crashes on Node 26 (see #8).
- #12 HTTP end-to-end (Node 20.9.0, throwaway DB, real logins): 15/15 — sign-up creates no account; mechanic 403 on list/create/update users and can't set own role via profile; disable cuts off a live session and blocks login; password reset works; admin can't disable self.
- New P&L compared with the old implementation on the same seeded data for 4 months (month edges, year rollover, removed docs, float sums) — identical.
- HTTP end-to-end on a local server (Node 20.9.0, throwaway DB) with real logins: 11/11 role checks pass (mechanic 403 on tax/payment-mode/settings writes and expense delete; legacy owner allowed; mechanic can list taxes, log expenses, see totals and P&L).
- Frontend `npm run build` succeeds on Node 20.9.0 and 26.
- **Not done:** clicking through the UI in a browser.

## Log

<!-- Newest first. One entry per completed item: what changed, files touched, how verified. -->

### #16 — Page reload spun forever (pre-existing)
- `frontend/src/apps/ErpApp.jsx` dispatched `'settings/REQUEST_SUCCESS'`; the reducer handles `'SETTINGS_REQUEST_SUCCESS'`. With settings cached (always, after login) any browser refresh stayed on the spinner, and the 10 s fallback used the same wrong type. Now uses the action-type constant. Verified by a browser reload before/after.

### #15 — Job cards & vendor credit bills
- Spec `specs/2026-12-19-job-cards-design.md`, plan `plans/2026-12-19-job-cards.md`.
- **Backend:** `Job` and `VendorBill` models + controllers; `POST /job/bill/:id` (claims the job before creating the invoice → one bill per job); `PATCH /vendorbill/settle|unsettle/:id` (un-settle admin-only); `GET /vendorbill/vendors`; invoice lines carry `kind` and invoices `partsTotal` (`utils/invoiceTotals.js`, shared by invoice create/update and billing via `createInvoiceRecord.js`); P&L revenue = service share of each payment (`utils/serviceShare.js`).
- **Frontend:** Jobs list + Open job, Job detail (services, outside parts, settle, status actions, Create bill), Vendor Bills page, Vehicles → Jobs history; `QuickAddVehicleModal` shared with the invoice form; invoice edit keeps line `kind` (`ItemRow` hidden field + `UpdateItem` submit).
- **Printed bill:** Job No., mileage, complaint; Services and Parts sections with subtotals for job bills; ordinary bills unchanged.

### #12 — Admin-managed user accounts
- **Sign-up removed:** `/api/register` route, `register.js`, frontend `RegisterForm.jsx`, register action/service, and the sign-up toggle on `Login.jsx`. A POST to `/api/register` now gets 401 and creates nothing.
- **Login page** no longer pre-fills `admin@admin.com` / `admin123`; shows "Need an account? Ask the garage admin."
- **New admin-only API** (`coreControllers/userController`, routes in `coreApi.js`): `GET /admin/list`, `POST /admin/create`, `PATCH /admin/update/:id` (name, surname, role, enabled), `PATCH /admin/password-update/:id`. Roles limited to `admin`/`mechanic`; responses never include password data.
- **Rules** (`backend/src/utils/userRules.js`): an admin can't demote or disable themselves; the last active admin can't be demoted or disabled.
- **Sessions:** disabling a user or resetting their password logs them out everywhere. `isValidAuthToken` now also rejects disabled accounts, so disabling takes effect immediately — previously only login checked `enabled`.
- **Replaced broken reset:** old `createUserController/updatePassword.js` deleted. It blocked resets whenever the *acting* admin was `admin@admin.com`, crashed with no password, and didn't log the user out.
- `coreControllers/setup.js` (unused) now creates the account `enabled: true`.
- **Frontend:** `pages/Users/index.jsx` (table + add/edit/reset-password modals + enable/disable, demo-account warning), `/users` route behind `AdminRoute`, **Users** item in the admin sidebar.
- Tests: `backend/test/userRules.test.js`, `backend/test/integration/users.test.js`. Integration files now use separate databases (`shelby-test-money`, `shelby-test-users`) because the runner executes files in parallel.

### #10 — Repo clean-up
- Deleted `features/` (44 translated IDURAR marketing pages), `doc/` (translated upstream READMEs), root `image.png` (upstream star-history chart), root `idurar-crm-erp.svg` (app uses its own copy in `frontend/src/style/images/`). Nothing referenced them.
- `.DS_Store` untracked and ignored. Kept `LICENSE`, contributing/security docs and `README.md`.

### #9 — P&L query
- `dashboardController/index.js`: one `$match` + `$bucket` aggregation per collection; boundaries are the month starts, so bucketing is identical to the old `[start, end)` ranges.
- Shaping + split moved to pure `buildPnl.js` (money via `currency.js`, so no float drift). Response shape unchanged.
- New shared `backend/src/utils/monthRange.js`.

### #8 — Node version
- Starting `src/server.js` on Node 26.3.0 crashes: `jsonwebtoken → jws → jwa@1.4.1 → buffer-equal-constant-time` uses `SlowBuffer`, removed in newer Node.
- Added `.nvmrc` (20.9.0, matching `engines`) at root, `backend/`, `frontend/`. Dependencies unchanged.

### #7 — Tests
- Node's built-in runner, no new dependencies: `backend/test/*.test.js` (roles, invoice lock, month range, expense query, P&L shaping).
- `backend/test/integration/money.test.js`: invoice update lock + `recordInvoicePayment` (one payment, idempotent, records only the difference), P&L totals/trend, expense list/summary. Runs only when `TEST_DATABASE` is set and drops that database — never point it at Atlas.

### #5 — Expense filters + total
- New `expenseController`: `list` filters by `month`/`category` (unknown values ignored, search text regex-escaped), newest first; `summary` returns `{ total, count }` for the same filters.
- Generic `components/DataTable` gained optional `config.listOptions` (kept across pagination, search and create/edit/delete reloads) and `config.dataTableHeader`.
- `pages/Expense/ExpenseFilterBar.jsx`: month picker + category select + total; refreshes whenever the list reloads.

### #6 — Legacy `owner` role
- New `backend/src/utils/roles.js` (`normalizeRole`, `isAdminRole`); `requireRole` normalises before checking, guards now list only `admin`.
- Setup scripts create `admin`; `Admin.role` default changed `owner` → `mechanic` (least privilege).
- `backend/src/setup/migrateOwnerRole.js` + `npm run migrate:owner-role`.
- `owner` stays in the enum and as an alias until the migration has run on Atlas — removing it first would lock existing admins out.
- Verified: `backend/test/roles.test.js`.

### #4 — Taxes and payment modes admin-only
- Sidebar: moved to `adminItems` (`NavigationContainer.jsx`); routes wrapped in `AdminRoute` (`routes.jsx`).
- Backend: `paymentmode`, `taxes` added to `ADMIN_ONLY_FULL` in `appApi.js` — create/update/delete need admin; read/list stay open for invoicing.

### #3 — Hide admin-only actions
- New `frontend/src/utils/permissions.js` (UI mirror of backend rules).
- `ErpPanelModule/DataTable.jsx`: per-row menu hides Edit on locked invoices, Delete on invoices for mechanics.
- `components/DataTable/DataTable.jsx`: hides Delete on expenses for mechanics.
- `ErpPanelModule/ReadItem.jsx`: Edit button hidden on locked invoices.

### #2 — Invoice edit lock
- New `backend/src/utils/invoiceLock.js`: locked when status is `sent`/`paid` or paymentStatus is `paid`/`partially`.
- `invoiceController/update.js`: 403 for mechanics on locked invoices; also returns 404 for a missing invoice (previously crashed).
- Verified: `backend/test/invoiceLock.test.js`.

### #1 — `.env` out of git
- `git rm --cached backend/.env` (file kept on disk); root `.gitignore` created with `.env` rules; `backend/.env.example` added.
- Secrets are still in git **history** and on GitHub — changing them is the real fix.
