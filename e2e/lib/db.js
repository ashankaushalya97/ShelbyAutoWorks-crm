// The database side of an e2e run: refuse to start on real data, snapshot the
// baseline, and wipe back to it afterwards. See spec §5–§6.
const { EJSON } = require('mongodb').BSON;

// Kept (restored from the snapshot). admins/adminpasswords: only the `admin` user.
const BASELINE_COLLECTIONS = ['admins', 'adminpasswords', 'paymentmodes', 'taxes', 'settings'];
// Emptied. Real Mongoose names: 'staffs', and 'upload ' (model is named 'Upload ').
const WIPED_COLLECTIONS = [
  'clients',
  'vehicles',
  'jobs',
  'vendorbills',
  'invoices',
  'quotes',
  'payments',
  'expenses',
  'staffs',
  'upload ',
];
const MARKER_COLLECTION = 'e2e_marker';
const MARKER = { _id: 'e2e-run-in-progress' };
const ADMIN_EMAIL = 'admin';

const KNOWN = new Set([...BASELINE_COLLECTIONS, ...WIPED_COLLECTIONS, MARKER_COLLECTION]);

async function preflight(db) {
  const problems = [];
  for (const name of WIPED_COLLECTIONS) {
    const n = await db.collection(name).countDocuments(); // soft-deleted rows count too
    if (n) problems.push(`${n} ${name}`);
  }
  const others = await db.collection('admins').countDocuments({ email: { $ne: ADMIN_EMAIL } });
  if (others) problems.push(`${others} users other than admin`);
  if (!(await db.collection('admins').findOne({ email: ADMIN_EMAIL }))) {
    problems.push(`no "${ADMIN_EMAIL}" user — is this the app's database?`);
  }
  for (const { name } of await db.listCollections({}, { nameOnly: true }).toArray()) {
    if (!KNOWN.has(name) && !name.startsWith('system.')) problems.push(`unknown collection ${name}`);
  }
  return { ok: problems.length === 0, problems };
}

// Plain JSON (canonical EJSON), so it can be written to disk and read back intact
async function snapshot(db) {
  const admin = await db.collection('admins').findOne({ email: ADMIN_EMAIL });
  const filters = {
    admins: { email: ADMIN_EMAIL },
    adminpasswords: { user: admin ? admin._id : null },
  };
  const docs = {};
  for (const name of BASELINE_COLLECTIONS) {
    docs[name] = await db.collection(name).find(filters[name] || {}).toArray();
  }
  return EJSON.serialize(docs, { relaxed: false });
}

async function wipeToBaseline(db, baseline) {
  const docs = EJSON.deserialize(baseline, { relaxed: false });
  for (const name of WIPED_COLLECTIONS) await db.collection(name).deleteMany({});
  for (const name of BASELINE_COLLECTIONS) {
    const keep = docs[name] || [];
    await db.collection(name).deleteMany({ _id: { $nin: keep.map((d) => d._id) } });
    for (const doc of keep) {
      await db.collection(name).replaceOne({ _id: doc._id }, doc, { upsert: true });
    }
  }
}

async function verifyBaseline(db, baseline) {
  const docs = EJSON.deserialize(baseline, { relaxed: false });
  const problems = [];
  for (const name of WIPED_COLLECTIONS) {
    const n = await db.collection(name).countDocuments();
    if (n) problems.push(`${n} left in ${name}`);
  }
  for (const name of BASELINE_COLLECTIONS) {
    const want = docs[name] || [];
    const have = await db.collection(name).countDocuments();
    if (want.length !== have) problems.push(`${name}: ${have} documents, baseline has ${want.length}`);
    // Contents too — e.g. the bill/quotation number counters in settings
    for (const doc of want) {
      const now = await db.collection(name).findOne({ _id: doc._id });
      const same = now && EJSON.stringify(now, { relaxed: false }) === EJSON.stringify(doc, { relaxed: false });
      if (!same) problems.push(`${name}: ${doc.settingKey || doc.email || doc.name || doc._id} differs from the baseline`);
    }
  }
  return { ok: problems.length === 0, problems };
}

// info: { runId, host, pid } — who is running, so others can tell
const setMarker = (db, info = {}) =>
  db.collection(MARKER_COLLECTION).replaceOne(MARKER, { ...MARKER, ...info, at: new Date() }, { upsert: true });
const clearMarker = (db) => db.collection(MARKER_COLLECTION).deleteOne(MARKER);
const getMarker = (db) => db.collection(MARKER_COLLECTION).findOne(MARKER);
const hasMarker = async (db) => !!(await getMarker(db));

// What a wipe would delete, for messages: "3 clients, 1 jobs"
async function dataCounts(db) {
  const parts = [];
  for (const name of WIPED_COLLECTIONS) {
    const n = await db.collection(name).countDocuments();
    if (n) parts.push(`${n} ${name.trim()}`);
  }
  const users = await db.collection('admins').countDocuments({ email: { $ne: ADMIN_EMAIL } });
  if (users) parts.push(`${users} users`);
  return parts.join(', ') || 'nothing';
}

module.exports = {
  BASELINE_COLLECTIONS,
  WIPED_COLLECTIONS,
  preflight,
  snapshot,
  wipeToBaseline,
  verifyBaseline,
  setMarker,
  clearMarker,
  getMarker,
  hasMarker,
  dataCounts,
};
