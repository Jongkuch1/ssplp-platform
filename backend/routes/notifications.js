const express = require('express');
const router = express.Router();
const User = require('../models/User');
const Notification = require('../models/Notification');
const auth = require('../middleware/auth');
const { HttpError, handle, requireId } = require('../utils');

// FR09: only in-app notifications are delivered. Email and SMS need a paid
// provider, so asking for them fails instead of reporting a false success.
router.post('/send', auth, auth.requireRole('teacher', 'admin'), handle(async (req, res) => {
  const { userId, message, channel = 'in-app', subject } = req.body;
  if (channel !== 'in-app') throw new HttpError(501, `${channel} notifications are not set up on this server`);
  if (!(await User.exists({ _id: requireId(userId, 'user') }))) throw new HttpError(404, 'User not found');
  const notification = await Notification.create({ userId, title: subject, message });
  res.json({ success: true, message: 'Notification sent', result: { success: true, channel, id: notification._id } });
}));

router.get('/:userId', auth, handle(async (req, res) => {
  if (req.params.userId !== req.user.id) throw new HttpError(403, 'You can only read your own notifications');
  const notifications = await Notification.find({ userId: req.user._id }).sort({ timestamp: -1 }).limit(100);
  res.json({ notifications });
}));

module.exports = router;
