const express = require('express');
const router = express.Router();
const AdaptiveProfile = require('../models/AdaptiveProfile');
const auth = require('../middleware/auth');
const { HttpError, handle, requireId, pick } = require('../utils');

// Get adaptive profile for student
router.get('/:studentId', auth, auth.requireSelfOrStaff('studentId'), handle(async (req, res) => {
  res.json(await AdaptiveProfile.find({ studentId: requireId(req.params.studentId) }));
}));

// Get adaptive profile for specific subject
router.get('/:studentId/:subject', auth, auth.requireSelfOrStaff('studentId'), handle(async (req, res) => {
  const profile = await AdaptiveProfile.findOne({
    studentId: requireId(req.params.studentId), subject: req.params.subject
  });
  res.json(profile || { performance: 0.5, difficulty: 'intermediate' });
}));

// Update adaptive profile
router.post('/', auth, handle(async (req, res) => {
  const { studentId, subject } = req.body;
  if (studentId !== req.user.id && req.user.role === 'student') {
    throw new HttpError(403, 'You can only update your own profile');
  }
  if (typeof subject !== 'string' || !subject) throw new HttpError(400, 'Subject is required');
  const profile = await AdaptiveProfile.findOneAndUpdate(
    { studentId: requireId(studentId, 'student'), subject },
    { ...pick(req.body, ['performance', 'difficulty']), lastUpdated: Date.now() },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
  );
  res.json(profile);
}));

module.exports = router;
