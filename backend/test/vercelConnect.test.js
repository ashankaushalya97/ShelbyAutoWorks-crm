const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createConnector } = require('../api/_connect');

test('connects once for requests that arrive together', async () => {
  let calls = 0;
  const ensure = createConnector(async () => calls++, () => false);
  await Promise.all([ensure(), ensure(), ensure()]);
  assert.equal(calls, 1);
});

test('a failed connection is retried by the next request', async () => {
  let calls = 0;
  const ensure = createConnector(async () => {
    calls++;
    if (calls === 1) throw new Error('connection timed out');
  }, () => false);
  await assert.rejects(ensure(), /connection timed out/);
  await ensure();
  assert.equal(calls, 2);
});

test('does not connect when already connected', async () => {
  let calls = 0;
  const ensure = createConnector(async () => calls++, () => true);
  await ensure();
  assert.equal(calls, 0);
});

test('connects again if the connection drops later', async () => {
  let calls = 0;
  let connected = false;
  const ensure = createConnector(async () => {
    calls++;
    connected = true;
  }, () => connected);
  await ensure();
  connected = false; // e.g. Atlas closed it while the function was frozen
  await ensure();
  assert.equal(calls, 2);
});
