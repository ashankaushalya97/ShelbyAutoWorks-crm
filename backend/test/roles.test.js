require('module-alias/register');
const { test } = require('node:test');
const assert = require('node:assert/strict');

const { normalizeRole, isAdminRole } = require('@/utils/roles');
const requireRole = require('@/controllers/middlewaresControllers/createAuthMiddleware/requireRole');

test('normalizeRole maps legacy owner to admin', () => {
  assert.equal(normalizeRole('owner'), 'admin');
  assert.equal(normalizeRole('admin'), 'admin');
  assert.equal(normalizeRole('mechanic'), 'mechanic');
  assert.equal(normalizeRole(undefined), undefined);
});

test('isAdminRole', () => {
  assert.equal(isAdminRole('admin'), true);
  assert.equal(isAdminRole('owner'), true);
  assert.equal(isAdminRole('mechanic'), false);
  assert.equal(isAdminRole(undefined), false);
});

const run = (middleware, role) => {
  let status = null;
  let nextCalled = false;
  const req = { admin: role ? { role } : undefined };
  const res = {
    status(code) {
      status = code;
      return this;
    },
    json() {
      return this;
    },
  };
  middleware(req, res, () => {
    nextCalled = true;
  });
  return { status, nextCalled };
};

test('requireRole(["admin"]) lets admin and legacy owner through', () => {
  const guard = requireRole(['admin']);
  assert.equal(run(guard, 'admin').nextCalled, true);
  assert.equal(run(guard, 'owner').nextCalled, true);
});

test('requireRole(["admin"]) blocks mechanic and anonymous with 403', () => {
  const guard = requireRole(['admin']);
  assert.deepEqual(run(guard, 'mechanic'), { status: 403, nextCalled: false });
  assert.deepEqual(run(guard, undefined), { status: 403, nextCalled: false });
});
