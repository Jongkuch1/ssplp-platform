const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const Meeting = require('../models/Meeting');
const auth = require('../middleware/auth');
const { HttpError, handle, requireId } = require('../utils');
const { loadFor, applyChange, presentMeeting } = require('../services/platform');

const mine = async req => (await loadFor({ ...req.user, account: req.account })).scheduledMeetings;

router.get('/', auth, handle(async (req, res) => res.json(await mine(req))));

router.get('/student/:studentId', auth, auth.requireSelfOrStaff('studentId'), handle(async (req, res) => {
  res.json((await mine(req)).filter(m => m.students.some(s => s.id === req.params.studentId)));
}));

router.post('/', auth, handle(async (req, res) => {
  const id = String(new mongoose.Types.ObjectId());
  await applyChange(req, { collection: 'scheduledMeetings', op: 'save', doc: { ...req.body, id } });
  res.status(201).json(presentMeeting(await Meeting.findById(id).lean()));
}));

router.put('/:id', auth, handle(async (req, res) => {
  const meeting = await Meeting.findById(requireId(req.params.id)).lean();
  if (!meeting) throw new HttpError(404, 'Meeting not found');
  await applyChange(req, {
    collection: 'scheduledMeetings', op: 'save', doc: { ...presentMeeting(meeting), ...req.body, id: req.params.id }
  });
  res.json(presentMeeting(await Meeting.findById(req.params.id).lean()));
}));

// Cancelling keeps the record
router.delete('/:id', auth, handle(async (req, res) => {
  const meeting = await Meeting.findById(requireId(req.params.id)).lean();
  if (!meeting) throw new HttpError(404, 'Meeting not found');
  await applyChange(req, {
    collection: 'scheduledMeetings', op: 'save', doc: { ...presentMeeting(meeting), status: 'cancelled' }
  });
  res.json({ message: 'Meeting cancelled' });
}));

module.exports = router;
