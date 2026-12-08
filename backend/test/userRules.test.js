require('module-alias/register');
const { test } = require('node:test');
const assert = require('node:assert/strict');

const { ASSIGNABLE_ROLES, checkUserChange } = require('@/utils/userRules');

const me = { _id: 'a1', role: 'admin', enabled: true };
const otherAdmin = { _id: 'a2', role: 'admin', enabled: true };
const mechanic = { _id: 'm1', role: 'mechanic', enabled: true };

test('only admin and mechanic can be assigned', () => {
  assert.deepEqual(ASSIGNABLE_ROLES, ['admin', 'mechanic']);
});

test('admins can change mechanics freely', () => {
  const base = { actor: me, otherActiveAdmins: 0 };
  assert.equal(checkUserChange({ ...base, target: mechanic, changes: { role: 'admin' } }), null);
  assert.equal(checkUserChange({ ...base, target: mechanic, changes: { enabled: false } }), null);
});

test('an admin cannot demote or disable themselves', () => {
  const base = { actor: me, target: me, otherActiveAdmins: 3 };
  assert.match(checkUserChange({ ...base, changes: { role: 'mechanic' } }), /your own/);
  assert.match(checkUserChange({ ...base, changes: { enabled: false } }), /your own/);
});

test('an admin can edit their own name, or re-save their own role unchanged', () => {
  const base = { actor: me, target: me, otherActiveAdmins: 0 };
  assert.equal(checkUserChange({ ...base, changes: { name: 'Ashan' } }), null);
  assert.equal(checkUserChange({ ...base, changes: { role: 'admin', enabled: true } }), null);
});

test('the last active admin cannot be demoted or disabled', () => {
  const base = { actor: me, target: otherAdmin };
  assert.match(
    checkUserChange({ ...base, otherActiveAdmins: 0, changes: { enabled: false } }),
    /at least one active admin/
  );
  assert.equal(
    checkUserChange({ ...base, otherActiveAdmins: 1, changes: { role: 'mechanic' } }),
    null
  );
});

test('legacy owner counts as admin for these rules', () => {
  const owner = { _id: 'o1', role: 'owner', enabled: true };
  assert.match(
    checkUserChange({
      actor: owner,
      target: owner,
      otherActiveAdmins: 2,
      changes: { role: 'mechanic' },
    }),
    /your own/
  );
  assert.equal(
    checkUserChange({
      actor: owner,
      target: owner,
      otherActiveAdmins: 2,
      changes: { role: 'admin' },
    }),
    null
  );
});
