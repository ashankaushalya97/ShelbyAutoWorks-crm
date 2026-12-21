// Integration tests for admin-managed user accounts against a real MongoDB.
// Skipped unless TEST_DATABASE is set — see money.test.js for how to run.
require('module-alias/register');
const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const mongoose = require('mongoose');
const { globSync } = require('glob');

const TEST_DATABASE = process.env.TEST_DATABASE;

describe('user management integration', { skip: !TEST_DATABASE && 'TEST_DATABASE not set' }, () => {
  let Admin, AdminPassword, users, auth;
  let boss; // the acting admin

  const call = (fn, req) =>
    new Promise((resolve, reject) => {
      const res = {
        status(code) {
          this.code = code;
          return this;
        },
        json(body) {
          resolve({ code: this.code, body });
        },
        cookie() {
          return this;
        },
      };
      Promise.resolve(fn(req, res)).catch(reject);
    });

  const login = (email, password) => call(auth.login, { body: { email, password } });

  // Resolves to the req.admin set by the auth middleware, or the 401 response
  const authenticate = (token) =>
    new Promise((resolve, reject) => {
      const req = { headers: { authorization: `Bearer ${token}` }, query: {} };
      const res = {
        status(code) {
          this.code = code;
          return this;
        },
        json(body) {
          resolve({ code: this.code, body });
        },
      };
      Promise.resolve(
        auth.isValidAuthToken(req, res, () => resolve({ code: 200, admin: req.admin }))
      ).catch(reject);
    });

  const create = (body, actor = boss) => call(users.create, { body, admin: actor });
  const update = (id, body, actor = boss) =>
    call(users.update, { params: { id: String(id) }, body, admin: actor });
  const resetPassword = (id, password, actor = boss) =>
    call(users.resetPassword, { params: { id: String(id) }, body: { password }, admin: actor });

  before(async () => {
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
    for (const f of globSync('./src/models/**/*.js')) require(path.resolve(f));
    users = require('@/controllers/coreControllers/userController');
    auth = require('@/controllers/coreControllers/adminAuth');
    Admin = mongoose.model('Admin');
    AdminPassword = mongoose.model('AdminPassword');
    // Own database per file — test files run in parallel and each drops its database
    await mongoose.connect(TEST_DATABASE, { dbName: 'shelby-test-users' });
  });

  beforeEach(async () => {
    await mongoose.connection.dropDatabase();
    boss = await new Admin({
      name: 'Boss',
      email: 'boss@example.com',
      role: 'admin',
      enabled: true,
    }).save();
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  test('create → user can log in with the given role; no password data is returned', async () => {
    const r = await create({
      name: 'Nimal',
      email: ' Nimal@Example.com ',
      password: 'spanner123',
      role: 'mechanic',
    });
    assert.equal(r.code, 201);
    assert.equal(r.body.result.email, 'nimal@example.com');
    assert.equal(r.body.result.role, 'mechanic');
    assert.equal(r.body.result.password, undefined);

    const l = await login('nimal@example.com', 'spanner123');
    assert.equal(l.code, 200);
    assert.equal(l.body.result.role, 'mechanic');
  });

  test('the main admin logs in with a plain username, not an email', async () => {
    const admin = await new Admin({ name: 'Admin', email: 'admin', role: 'admin', enabled: true }).save();
    const salt = 'salt-admin';
    await new AdminPassword({
      user: admin._id,
      salt,
      password: new AdminPassword().generateHash(salt, 'garage-pass'),
      emailVerified: true,
    }).save();

    assert.equal((await login('admin', 'garage-pass')).code, 200);
    assert.equal((await login(' Admin ', 'garage-pass')).code, 200);
    assert.equal((await login('', 'garage-pass')).code, 409);
  });

  test('create rejects duplicates, short passwords and unknown roles', async () => {
    await create({ name: 'A', email: 'a@example.com', password: 'longenough', role: 'mechanic' });
    assert.equal(
      (
        await create({
          name: 'B',
          email: 'A@example.com',
          password: 'longenough',
          role: 'mechanic',
        })
      ).code,
      409
    );
    assert.equal(
      (await create({ name: 'C', email: 'c@example.com', password: 'short', role: 'mechanic' }))
        .code,
      400
    );
    assert.equal(
      (await create({ name: 'D', email: 'd@example.com', password: 'longenough', role: 'owner' }))
        .code,
      400
    );
  });

  test('list returns users without password fields, legacy owner shown as admin', async () => {
    await new Admin({ name: 'Old', email: 'old@example.com', role: 'owner', enabled: true }).save();
    const r = await call(users.list, { admin: boss });
    assert.deepEqual(
      r.body.result.map((u) => [u.email, u.role]),
      [
        ['boss@example.com', 'admin'],
        ['old@example.com', 'admin'],
      ]
    );
    assert.ok(r.body.result.every((u) => !('password' in u) && !('salt' in u)));
  });

  test('disabling a user ends their current session immediately', async () => {
    const { body } = await create({
      name: 'M',
      email: 'm@example.com',
      password: 'spanner123',
      role: 'mechanic',
    });
    const token = (await login('m@example.com', 'spanner123')).body.result.token;
    assert.equal((await authenticate(token)).code, 200);

    assert.equal((await update(body.result._id, { enabled: false })).code, 200);
    assert.equal((await authenticate(token)).code, 401);
    assert.equal((await login('m@example.com', 'spanner123')).code, 409); // login refuses disabled

    await update(body.result._id, { enabled: true });
    assert.equal((await login('m@example.com', 'spanner123')).code, 200);
  });

  test('a disabled account is refused even if its session was not cleared', async () => {
    const { body } = await create({
      name: 'M',
      email: 'm@example.com',
      password: 'spanner123',
      role: 'mechanic',
    });
    const token = (await login('m@example.com', 'spanner123')).body.result.token;
    await Admin.updateOne({ _id: body.result._id }, { enabled: false }); // e.g. disabled directly in Atlas
    assert.equal((await authenticate(token)).code, 401);
  });

  test('promote a mechanic to admin and back', async () => {
    const { body } = await create({
      name: 'M',
      email: 'm@example.com',
      password: 'spanner123',
      role: 'mechanic',
    });
    assert.equal((await update(body.result._id, { role: 'admin' })).body.result.role, 'admin');
    assert.equal(
      (await update(body.result._id, { role: 'mechanic' })).body.result.role,
      'mechanic'
    );
  });

  test('an admin cannot demote or disable themselves', async () => {
    assert.equal((await update(boss._id, { role: 'mechanic' })).code, 400);
    assert.equal((await update(boss._id, { enabled: false })).code, 400);
    assert.equal((await update(boss._id, { name: 'Big Boss' })).code, 200);
  });

  test('the last active admin cannot be demoted by another admin who is being disabled', async () => {
    // Two admins; disable one → the other is now the last admin and is protected
    const { body } = await create({
      name: 'P2',
      email: 'p2@example.com',
      password: 'partner123',
      role: 'admin',
    });
    const partner = await Admin.findById(body.result._id);
    assert.equal((await update(boss._id, { enabled: false }, partner)).code, 200);
    // boss is disabled, so partner is the only active admin; a (hypothetical) stale admin
    // session for boss must not be able to demote partner
    assert.equal((await update(partner._id, { role: 'mechanic' }, boss)).code, 400);
  });

  test('reset password: new password works, old one and old sessions do not', async () => {
    const { body } = await create({
      name: 'M',
      email: 'm@example.com',
      password: 'spanner123',
      role: 'mechanic',
    });
    const token = (await login('m@example.com', 'spanner123')).body.result.token;

    assert.equal((await resetPassword(body.result._id, 'wrench4567')).code, 200);
    assert.equal((await authenticate(token)).code, 401);
    assert.notEqual((await login('m@example.com', 'spanner123')).code, 200);
    assert.equal((await login('m@example.com', 'wrench4567')).code, 200);
  });

  test('reset password refuses own account, short passwords and unknown users', async () => {
    assert.equal((await resetPassword(boss._id, 'newpassword1')).code, 400);
    const { body } = await create({
      name: 'M',
      email: 'm@example.com',
      password: 'spanner123',
      role: 'mechanic',
    });
    assert.equal((await resetPassword(body.result._id, 'short')).code, 400);
    assert.equal((await resetPassword(new mongoose.Types.ObjectId(), 'longenough1')).code, 404);
    assert.equal((await resetPassword('not-an-id', 'longenough1')).code, 404);
  });
});
