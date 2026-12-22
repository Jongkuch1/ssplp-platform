const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const Quiz = require('../models/Quiz');
const auth = require('../middleware/auth');
const { HttpError, handle, requireId } = require('../utils');
const { loadFor, applyChange, presentContent } = require('../services/platform');

router.get('/', auth, handle(async (req, res) => {
  res.json((await loadFor({ ...req.user, account: req.account })).quizzes);
}));

router.post('/', auth, handle(async (req, res) => {
  const id = String(new mongoose.Types.ObjectId());
  await applyChange(req, { collection: 'quizzes', op: 'save', doc: { ...req.body, id } });
  res.status(201).json(presentContent(await Quiz.findById(id).lean()));
}));

// Approve or reject
router.put('/:id/status', auth, auth.requireRole('admin'), handle(async (req, res) => {
  const quiz = await Quiz.findById(requireId(req.params.id)).lean();
  if (!quiz) throw new HttpError(404, 'Quiz not found');
  await applyChange(req, { collection: 'quizzes', op: 'save', doc: { id: req.params.id, status: req.body.status } });
  res.json(presentContent(await Quiz.findById(req.params.id).lean()));
}));

module.exports = router;
