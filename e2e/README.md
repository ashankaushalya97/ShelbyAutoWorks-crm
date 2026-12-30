# End-to-end tests (Playwright)

Clicks through the deployed app as the admin and as a mechanic, covering every feature.

> **⚠ This suite wipes the database after every run.** It puts the database back to its
> starting state: the `admin` user, the payment methods, settings and taxes. Everything
> else (customers, vehicles, jobs, bills, quotations, payments, expenses, staff, other
> users) is deleted. **It refuses to run if the database has any of those already**, so
> it can't delete real data. Once the garage uses the site for real, these tests need
> their own database.

## Setup (once)

```bash
cd e2e
npm install
npx playwright install chromium
cp .env.example .env     # then fill in E2E_DATABASE and E2E_ADMIN_PASSWORD
```

`E2E_DATABASE` is the same connection string the deployed backend uses. `.env` is
git-ignored, so never commit it.

## Running

```bash
npm test          # the whole suite, headless; wipes back to the baseline afterwards
npm run test:ui   # Playwright's UI mode, to step through tests
npm run report    # the last HTML report (screenshots, video and trace on failures)
npm run clean     # after a killed run: shows what it would delete; add -- --yes to wipe
npm run test:db   # tests for the wipe code itself (needs a LOCAL mongod in TEST_DATABASE)
```

## How a run works

1. **Before:** checks that the database is at its baseline (and repairs a run that was
   killed). It saves a copy of the baseline to `.state/baseline.json`, then creates
   one mechanic, one customer and one vehicle for the tests to share.
2. **Tests:** one at a time, in file order. Each creates only the records it's testing,
   named starting with `E2E`.
3. **After** (pass or fail): deletes everything else, restores the saved baseline
   (including the bill and quotation number counters), checks every document matches,
   and checks that `admin` can still log in.

## Safety

- **The suite only wipes for its own run.** The run writes a marker with a run ID into
  the database and the same ID into `.state/baseline.json`. Clean-up runs only when both
  match and the database name matches. A leftover file with no run in progress is set
  aside as `baseline.stale-*.json` and never applied.
- **It checks it has the right database.** The admin account the backend logs in must
  be the same record as the admin in `E2E_DATABASE`, or the run stops.
- **It won't recover a crash silently.** A crashed run on this machine within the last
  2 hours is repaired automatically, and the log says what was deleted. Older crashes,
  crashes from other machines, and runs still going are refused: check the site, then
  use `npm run clean` (which shows what it would delete) and `npm run clean -- --yes`.
- **Secrets:** `.state/` files are owner-only (they hold the admin's password hash).
  Saved logins in `.auth/` are deleted after each run. The login tests record no trace
  or video, so the admin password never ends up in a report.
- **While a run is going** (about 2–3 minutes), test records named `E2E…` are visible on
  the live site, and settings changes show (e.g. a test company address on printed bills).

## Known app bugs

These tests are marked `test.fail()`: they describe what the app *should* do and
currently fail. When one of these bugs is fixed, its test passes, which Playwright
reports as an error. Remove the `test.fail()` line then.

| Test | Bug |
|---|---|
| `auth` › a page that needs a login shows the login form | Signed out, a bookmarked page shows Error 404 instead of the login form |
| `profile` › admin edits their name | Profile Save calls `admin/profile/update/<id>`; the backend route is `admin/profile/update`, so it fails with a 404 |
| `profile` › save without a last name | The profile form requires Last Name |
| `quotes` › the dashboard calls them Quotation too | The dashboard still says "Quote" / "Recent Quotes" |
| `quotes` › Convert to Invoice | The button calls an IDURAR "upgrade to premium" stub that creates nothing |
