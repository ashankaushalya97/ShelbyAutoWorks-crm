// By hand, after a run killed so hard that globalTeardown never ran:
//   npm run clean            shows what would be deleted
//   npm run clean -- --yes   wipes back to the saved baseline
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const db = require('../lib/db');
const { decideRestore } = require('../lib/safety');
const { withDb, restore, readBaseline } = require('../lib/lifecycle');

withDb(async (database) => {
  const marker = await db.getMarker(database);
  const decision = decideRestore({ marker, baseline: readBaseline(), dbName: database.databaseName });
  if (decision.action === 'restore' && !process.argv.includes('--yes')) {
    console.log(`[e2e] would delete: ${await db.dataCounts(database)}`);
    console.log('[e2e] and restore the admin, payment methods, taxes and settings saved at', marker.at);
    console.log('[e2e] check none of that is real data, then run: npm run clean -- --yes');
    return;
  }
  if (!(await restore(database))) console.log('[e2e] nothing to restore — no interrupted run found');
}).catch((error) => {
  console.error(error.message);
  process.exit(1);
});
