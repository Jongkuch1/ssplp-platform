const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const Setting = require('../models/Setting');
const auth = require('../middleware/auth');
const { HttpError, handle, audit } = require('../utils');
const { findByEmail, createAccount } = require('../services/accounts');
const { presentUser } = require('../services/platform');

const LOCK_MINUTES = 15;

const signToken = user =>
  jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET, { expiresIn: '7d' });

router.post('/register', handle(async (req, res) => {
  // Anyone can reach this route, so it can't hand out admin accounts.
  // Admins add other admins from Manage Users.
  if (req.body.role === 'admin') {
    throw new HttpError(403, 'Administrator accounts are created by an existing administrator');
  }
  const user = await createAccount(req.body);
  await audit(req, 'user_registered', { role: user.role }, user.email);
  res.status(201).json({ token: signToken(user), user: presentUser(user) });
}));

router.post('/login', handle(async (req, res) => {
  const { email, password } = req.body;
  if (typeof email !== 'string' || typeof password !== 'string') {
    throw new HttpError(400, 'Email and password are required');
  }
  const name = email.trim().toLowerCase();

  const settings = (await Setting.findById('system')) || new Setting();
  const failures = await AuditLog.countDocuments({
    action: 'login_failed',
    user: name,
    ip: req.ip,
    timestamp: { $gt: new Date(Date.now() - LOCK_MINUTES * 60000) }
  });
  if (failures >= settings.maxLoginAttempts) {
    throw new HttpError(429, `Too many failed attempts. Try again in ${LOCK_MINUTES} minutes.`);
  }

  const user = await findByEmail(email);
  if (!user || !(await bcrypt.compare(password, user.password))) {
    await audit(req, 'login_failed', {}, name);
    throw new HttpError(400, 'Invalid credentials');
  }
  if (user.status === 'inactive') {
    throw new HttpError(403, 'This account has been deactivated. Contact your administrator.');
  }

  await User.updateOne({ _id: user._id }, { lastActive: new Date() });
  await audit(req, 'login', {}, user.email);
  res.json({ token: signToken(user), user: presentUser(user) });
}));

router.get('/me', auth, (req, res) => res.json(presentUser(req.account)));

router.put('/password', auth, handle(async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  if (typeof newPassword !== 'string' || newPassword.length < 6) {
    throw new HttpError(400, 'The new password must be at least 6 characters');
  }
  const user = await User.findById(req.user._id);
  if (!(await bcrypt.compare(String(currentPassword ?? ''), user.password))) {
    throw new HttpError(400, 'The current password is wrong');
  }
  user.password = await bcrypt.hash(newPassword, 10);
  await user.save();
  await audit(req, 'password_changed');
  res.json({ message: 'Password changed' });
}));

module.exports = router;
