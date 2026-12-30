// Spec §6 steps 6–7: wipe back to the baseline and verify — on pass and on fail.
const { withDb, restore } = require('./lib/lifecycle');

module.exports = async () => {
  await withDb(restore);
};
