// Spec §6 steps 6–7: wipe back to the baseline and verify — on pass and on fail.
// Playwright runs this even when globalSetup failed, so it only acts for a run that
// got as far as writing its marker (E2E_RUN_ID), and restore() checks that too.
const { withDb, restore } = require('./lib/lifecycle');

module.exports = async () => {
  if (!process.env.E2E_RUN_ID) return;
  await withDb(restore);
};
