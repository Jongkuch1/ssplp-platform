const express = require('express');
const router = express.Router();
const User = require('../models/User');
const auth = require('../middleware/auth');
const { HttpError, handle, requireId, audit } = require('../utils');
const { createAccount, temporaryPassword } = require('../services/accounts');
const { loadFor, applyChange, presentUser } = require('../services/platform');

// The people the signed-in person is allowed to see
router.get('/', auth, handle(async (req, res) => {
  res.json((await loadFor({ ...req.user, account: req.account })).users);
}));

// An admin adds an account. Without a password, one is made up and returned once.
router.post('/', auth, auth.requireRole('admin'), handle(async (req, res) => {
  const password = req.body.password || temporaryPassword();
  const user = await createAccount({ ...req.body, password });
  await audit(req, 'user_created', { email: user.email, role: user.role });
  res.status(201).json({ user: presentUser(user), temporaryPassword: req.body.password ? undefined : password });
}));

router.get('/:id', auth, auth.requireSelfOrStaff('id'), handle(async (req, res) => {
  const user = await User.findById(requireId(req.params.id)).select('-password');
  if (!user) throw new HttpError(404, 'User not found');
  res.json(presentUser(user));
}));

router.put('/:id', auth, handle(async (req, res) => {
  await applyChange(req, { collection: 'users', op: 'save', doc: { ...req.body, id: req.params.id } });
  res.json(presentUser(await User.findById(req.params.id).select('-password')));
}));

module.exports = router;
