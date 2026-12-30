// When may a run touch the database? Pure decisions, kept apart so they can be tested.

const MAX_RECOVERY_AGE_MS = 2 * 60 * 60 * 1000; // older crash markers need `npm run clean`

// Teardown / clean: wipe only for the run that wrote both the marker and the file,
// on the database the file was taken from. Anything else must not wipe.
function decideRestore({ marker, baseline, dbName }) {
  if (!marker && !baseline) return { action: 'none' };
  if (!marker) return { action: 'stale', reason: 'baseline file with no run in progress' };
  if (!baseline) {
    return { action: 'refuse', reason: `run ${marker.runId} is marked in progress but its baseline file is missing — restore by hand` };
  }
  if (baseline.runId !== marker.runId) {
    return { action: 'refuse', reason: `the baseline file is from another run (${baseline.runId}, database marked by ${marker.runId})` };
  }
  if (baseline.db !== dbName) {
    return { action: 'refuse', reason: `the baseline file is from database "${baseline.db}", not "${dbName}"` };
  }
  return { action: 'restore' };
}

// Setup found a marker: recover only a recent crash of a run on this machine that isn't running
function decideRecovery({ marker, now, host, isAlive }) {
  const age = now - new Date(marker.at);
  if (marker.host !== host) {
    return { action: 'refuse', reason: `a run from ${marker.host} is in progress (or crashed there)` };
  }
  if (isAlive(marker.pid)) return { action: 'refuse', reason: `another run (pid ${marker.pid}) is in progress` };
  if (age > MAX_RECOVERY_AGE_MS) {
    return {
      action: 'refuse',
      reason: `a run crashed ${Math.round(age / 60000)} minutes ago; the site may hold real data since. Check it, then: npm run clean -- --yes`,
    };
  }
  return { action: 'recover' };
}

const isAlive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

module.exports = { decideRestore, decideRecovery, isAlive, MAX_RECOVERY_AGE_MS };
