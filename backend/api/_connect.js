// One database connection per function instance, made on the first request.
// A failed attempt is forgotten, so the next request tries again instead of the
// instance staying broken until Vercel replaces it.
function createConnector(connect, isConnected) {
  let pending = null;
  return function ensureConnected() {
    if (isConnected()) return Promise.resolve();
    if (!pending) {
      // Cleared once settled: a later drop gets a fresh attempt, not this old result
      pending = Promise.resolve()
        .then(connect)
        .finally(() => {
          pending = null;
        });
    }
    return pending;
  };
}

module.exports = { createConnector };
