const { isAdminRole } = require('./roles');

const ASSIGNABLE_ROLES = ['admin', 'mechanic'];

// Guards on admin-managed account changes. Returns an error message, or null if
// allowed. `otherActiveAdmins` is the number of enabled admins besides `target`.
const checkUserChange = ({ actor, target, changes, otherActiveAdmins }) => {
  const losesAdmin =
    isAdminRole(target.role) &&
    target.enabled &&
    ((changes.role !== undefined && !isAdminRole(changes.role)) || changes.enabled === false);

  if (!losesAdmin) return null;

  // Stops an admin locking themselves out mid-session
  if (String(actor._id) === String(target._id)) {
    return "You can't remove admin access from your own account or disable it.";
  }
  if (otherActiveAdmins < 1) {
    return 'There must be at least one active admin.';
  }
  return null;
};

module.exports = { ASSIGNABLE_ROLES, checkUserChange };
