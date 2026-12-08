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

## Owner actions

1. **Change secrets (#1):** new MongoDB Atlas password → update `DATABASE` in `backend/.env`; generate a new `JWT_SECRET` (e.g. `openssl rand -hex 32`) — this logs everyone out. Optionally purge `backend/.env` from git history (`git filter-repo`) — rewrites history, needs a force-push.
2. **Run the role migration (#6)** after deploying: `cd backend && npm run migrate:owner-role`. Then the `owner` alias in `backend/src/utils/roles.js` and the `Admin.role` enum can be removed.
3. **Use Node 20 (#8):** `nvm use` in the repo (reads `.nvmrc`).
4. ~~Decide on #12~~ — decided: admin-managed accounts (see #12).
5. **Demo account (#12):** if `admin@admin.com` exists in Atlas, sign in as a real admin → **Users** → disable it (or reset its password). The Users page shows a warning while it's active. If it is your *only* admin, first create your own admin account, sign in as it, then disable the demo one.
6. **Create the real accounts (#12):** one admin per partner and a mechanic login, from **Users → Add user**.

## Verification (2026-12-08)

- `npm test` (backend): 44/44 pass on Node 20.9.0 with `TEST_DATABASE` set (local throwaway mongod); 25/25 unit, integration skipped, without it. Integration tests need Node 20 — `jsonwebtoken` crashes on Node 26 (see #8).
- #12 HTTP end-to-end (Node 20.9.0, throwaway DB, real logins): 15/15 — sign-up creates no account; mechanic 403 on list/create/update users and can't set own role via profile; disable cuts off a live session and blocks login; password reset works; admin can't disable self.
- New P&L compared with the old implementation on the same seeded data for 4 months (month edges, year rollover, removed docs, float sums) — identical.
- HTTP end-to-end on a local server (Node 20.9.0, throwaway DB) with real logins: 11/11 role checks pass (mechanic 403 on tax/payment-mode/settings writes and expense delete; legacy owner allowed; mechanic can list taxes, log expenses, see totals and P&L).
- Frontend `npm run build` succeeds on Node 20.9.0 and 26.
- **Not done:** clicking through the UI in a browser.

## Log

<!-- Newest first. One entry per completed item: what changed, files touched, how verified. -->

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
