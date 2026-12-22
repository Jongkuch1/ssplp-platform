const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const Message = require('../models/Message');
const auth = require('../middleware/auth');
const { HttpError, handle, requireId } = require('../utils');
const { applyChange, presentMessage } = require('../services/platform');

// The signed-in person's conversation with one other person
router.get('/', auth, handle(async (req, res) => {
  const { userId1, userId2 } = req.query;
  if (![userId1, userId2].includes(req.user.id)) throw new HttpError(403, 'You can only read your own messages');
  const other = requireId(userId1 === req.user.id ? userId2 : userId1, 'user');
  const messages = await Message.find({
    $or: [{ from: req.user._id, to: other }, { from: other, to: req.user._id }]
  }).sort({ timestamp: 1 }).lean();
  res.json(messages.map(presentMessage));
}));

router.get('/conversations/:userId', auth, handle(async (req, res) => {
  if (req.params.userId !== req.user.id) throw new HttpError(403, 'You can only read your own messages');
  const messages = await Message.find({ $or: [{ from: req.user._id }, { to: req.user._id }] })
    .populate('from to', 'name email').sort({ timestamp: -1 });
  res.json(messages);
}));

router.post('/', auth, handle(async (req, res) => {
  const id = String(new mongoose.Types.ObjectId());
  await applyChange(req, { collection: 'messages', op: 'save', doc: { ...req.body, id } });
  res.status(201).json(presentMessage(await Message.findById(id).lean()));
}));

router.put('/:id/read', auth, handle(async (req, res) => {
  const message = await Message.findOneAndUpdate(
    { _id: requireId(req.params.id), to: req.user._id }, { read: true }, { new: true }).lean();
  if (!message) throw new HttpError(404, 'Message not found');
  res.json(presentMessage(message));
}));

module.exports = router;
