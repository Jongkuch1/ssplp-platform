const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const Assignment = require('../models/Assignment');
const auth = require('../middleware/auth');
const { HttpError, handle, requireId } = require('../utils');
const { loadFor, applyChange, presentContent } = require('../services/platform');

router.get('/', auth, handle(async (req, res) => {
  res.json((await loadFor({ ...req.user, account: req.account })).assignments);
}));

router.post('/', auth, handle(async (req, res) => {
  const id = String(new mongoose.Types.ObjectId());
  await applyChange(req, { collection: 'assignments', op: 'save', doc: { ...req.body, id } });
  res.status(201).json(presentContent(await Assignment.findById(id).lean()));
}));

// Approve or reject
router.put('/:id/status', auth, auth.requireRole('admin'), handle(async (req, res) => {
  const assignment = await Assignment.findById(requireId(req.params.id)).lean();
  if (!assignment) throw new HttpError(404, 'Assignment not found');
  await applyChange(req, { collection: 'assignments', op: 'save', doc: { id: req.params.id, status: req.body.status } });
  res.json(presentContent(await Assignment.findById(req.params.id).lean()));
}));

module.exports = router;
