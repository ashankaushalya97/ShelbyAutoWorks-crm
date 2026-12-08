// 'owner' is the legacy IDURAR admin role. Accounts are converted to 'admin' by
// src/setup/migrateOwnerRole.js; until that has run everywhere, 'owner' is still
// treated as 'admin' so existing logins keep their access.
const LEGACY_ADMIN_ROLE = 'owner';

const normalizeRole = (role) => (role === LEGACY_ADMIN_ROLE ? 'admin' : role);

const isAdminRole = (role) => normalizeRole(role) === 'admin';

module.exports = { normalizeRole, isAdminRole };
