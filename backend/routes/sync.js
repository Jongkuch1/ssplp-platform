const express = require('express');
const router = express.Router();
const Setting = require('../models/Setting');
const User = require('../models/User');
const auth = require('../middleware/auth');
const { HttpError, handle, audit, pick } = require('../utils');
const { loadFor, applyChange } = require('../services/platform');

// Everything the signed-in person's pages show.
router.get('/', auth, handle(async (req, res) => {
  if (Date.now() - new Date(req.account.lastActive || 0) > 5 * 60000) {
    await User.updateOne({ _id: req.user._id }, { lastActive: new Date() });
  }
  res.json(await loadFor({ ...req.user, account: req.account }));
}));

// Saves changes in order. One bad change doesn't block the rest.
router.post('/', auth, handle(async (req, res) => {
  const { changes } = req.body;
  if (!Array.isArray(changes) || changes.length > 500) throw new HttpError(400, 'Send a list of up to 500 changes');
  const results = [];
  for (const change of changes) {
    try {
      results.push({ ok: true, doc: await applyChange(req, change || {}) });
    } catch (error) {
      const known = error.status || (['ValidationError', 'CastError'].includes(error.name) && 400);
      if (!known) throw error;
      results.push({ ok: false, status: known, message: error.message });
    }
  }
  res.json({ results });
}));

router.put('/settings', auth, auth.requireRole('admin'), handle(async (req, res) => {
  const values = pick(req.body, ['smsProvider', 'emailProvider', 'notificationsEnabled', 'encryptionEnabled',
    'maxLoginAttempts', 'sessionTimeout']);
  const settings = await Setting.findByIdAndUpdate('system', values,
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true });
  await audit(req, 'settings_updated', values);
  res.json(settings);
}));

module.exports = router;
