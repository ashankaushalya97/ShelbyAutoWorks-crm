// By hand, after a run killed so hard that globalTeardown never ran: npm run clean
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const { withDb, restore } = require('../lib/lifecycle');

withDb(restore)
  .then((restored) => {
    if (!restored) console.log('[e2e] nothing to restore — no interrupted run found');
  })
  .catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
