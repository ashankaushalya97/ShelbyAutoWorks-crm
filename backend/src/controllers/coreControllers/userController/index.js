const Joi = require('joi');
const mongoose = require('mongoose');
const { generate: uniqueId } = require('shortid');

const { normalizeRole } = require('@/utils/roles');
const { ASSIGNABLE_ROLES, checkUserChange } = require('@/utils/userRules');

// Admin-managed user accounts (replaces public self-registration).
// All routes are admin-only — see routes/coreRoutes/coreApi.js.

const Admin = mongoose.model('Admin');
const AdminPassword = mongoose.model('AdminPassword');

const MIN_PASSWORD = 8;

const toPublic = (user) => ({
  _id: user._id,
  name: user.name,
  surname: user.surname,
  email: user.email,
  role: normalizeRole(user.role),
  enabled: user.enabled,
  created: user.created,
});

const fail = (res, code, message) =>
  res.status(code).json({ success: false, result: null, message });

const validate = (schema, body) => {
  const { error, value } = schema.validate(body, { stripUnknown: true });
  return { error: error?.details[0]?.message, value };
};

const findUser = (id) =>
  mongoose.isValidObjectId(id) ? Admin.findOne({ _id: id, removed: false }) : null;

// Ends every session of a user — they must log in again
const logOutEverywhere = (userId) =>
  AdminPassword.updateOne({ user: userId }, { $set: { loggedSessions: [] } });

const list = async (req, res) => {
  const users = await Admin.find({ removed: false }).sort({ created: 1 });
  return res.status(200).json({
    success: true,
    result: users.map(toPublic),
    message: 'Users retrieved',
  });
};

const createSchema = Joi.object({
  name: Joi.string().trim().required(),
  surname: Joi.string().trim().allow('').optional(),
  email: Joi.string()
    .trim()
    .lowercase()
    .email({ tlds: { allow: false } })
    .required(),
  password: Joi.string().min(MIN_PASSWORD).required(),
  role: Joi.string()
    .valid(...ASSIGNABLE_ROLES)
    .required(),
});

const create = async (req, res) => {
  const { error, value } = validate(createSchema, req.body);
  if (error) return fail(res, 400, error);

  if (await Admin.findOne({ email: value.email, removed: false })) {
    return fail(res, 409, 'An account with this email already exists.');
  }

  const user = await new Admin({
    name: value.name,
    surname: value.surname || '',
    email: value.email,
    role: value.role,
    enabled: true,
  }).save();

  try {
    const salt = uniqueId();
    const passwordDoc = new AdminPassword();
    await new AdminPassword({
      user: user._id,
      salt,
      password: passwordDoc.generateHash(salt, value.password),
      emailVerified: true,
    }).save();
  } catch (e) {
    // Don't leave an account that can never log in
    await Admin.deleteOne({ _id: user._id });
    throw e;
  }

  return res.status(201).json({ success: true, result: toPublic(user), message: 'User created' });
};

const updateSchema = Joi.object({
  name: Joi.string().trim().optional(),
  surname: Joi.string().trim().allow('').optional(),
  role: Joi.string()
    .valid(...ASSIGNABLE_ROLES)
    .optional(),
  enabled: Joi.boolean().optional(),
}).min(1);

const update = async (req, res) => {
  const { error, value: changes } = validate(updateSchema, req.body);
  if (error) return fail(res, 400, error);

  const target = await findUser(req.params.id);
  if (!target) return fail(res, 404, 'User not found.');

  const otherActiveAdmins = await Admin.countDocuments({
    _id: { $ne: target._id },
    removed: false,
    enabled: true,
    role: { $in: ['admin', 'owner'] },
  });

  const refusal = checkUserChange({ actor: req.admin, target, changes, otherActiveAdmins });
  if (refusal) return fail(res, 400, refusal);

  const user = await Admin.findOneAndUpdate({ _id: target._id }, { $set: changes }, { new: true });
  if (changes.enabled === false) await logOutEverywhere(target._id);

  return res.status(200).json({ success: true, result: toPublic(user), message: 'User updated' });
};

const passwordSchema = Joi.object({ password: Joi.string().min(MIN_PASSWORD).required() });

const resetPassword = async (req, res) => {
  const { error, value } = validate(passwordSchema, req.body);
  if (error) return fail(res, 400, error);

  const target = await findUser(req.params.id);
  if (!target) return fail(res, 404, 'User not found.');

  if (String(target._id) === String(req.admin._id)) {
    return fail(res, 400, 'Change your own password from your profile page.');
  }

  const salt = uniqueId();
  const passwordDoc = new AdminPassword();
  const result = await AdminPassword.updateOne(
    { user: target._id, removed: false },
    // New password ends any existing sessions
    { $set: { salt, password: passwordDoc.generateHash(salt, value.password), loggedSessions: [] } }
  );
  if (result.matchedCount === 0) return fail(res, 404, 'User password record not found.');

  return res.status(200).json({ success: true, result: {}, message: 'Password reset' });
};

module.exports = { list, create, update, resetPassword };
