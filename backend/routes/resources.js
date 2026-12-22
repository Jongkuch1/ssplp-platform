const express = require('express');
const router = express.Router();
const Resource = require('../models/Resource');
const auth = require('../middleware/auth');
const { HttpError, handle, requireId, audit } = require('../utils');
const { loadFor, presentResource } = require('../services/platform');

// Vercel refuses request bodies over 4.5 MB, and base64 adds a third.
const MAX_BYTES = 3 * 1024 * 1024;
const TYPES = /\.(pdf|docx?|pptx?|txt|mp3|m4a|wav|ogg|mp4|webm|png|jpe?g)$/i;

router.get('/', auth, handle(async (req, res) => {
  res.json((await loadFor({ ...req.user, account: req.account })).resources);
}));

router.post('/', auth, auth.requireRole('teacher', 'admin'), handle(async (req, res) => {
  const { title, subject, grade, type, description, fileName, fileData } = req.body;
  if (!title || !subject || !type) throw new HttpError(400, 'Title, subject and type are required');
  if (typeof fileData !== 'string' || !TYPES.test(fileName || '')) {
    throw new HttpError(400, 'Choose a PDF, Word, PowerPoint, text, audio, video or picture file');
  }
  const file = Buffer.from(fileData.slice(fileData.indexOf(',') + 1), 'base64');
  if (!file.length) throw new HttpError(400, 'The file is empty');
  if (file.length > MAX_BYTES) throw new HttpError(413, 'The file is too large. The limit is 3 MB.');

  const resource = await Resource.create({
    title, subject, grade, type, description, fileName, size: file.length, fileData: file,
    teacherId: req.user._id, status: req.user.role === 'admin' ? 'approved' : 'pending'
  });
  await audit(req, 'resource_uploaded', { title });
  res.status(201).json(presentResource(resource));
}));

router.get('/:id/file', auth, handle(async (req, res) => {
  const resource = await Resource.findById(requireId(req.params.id)).select('+fileData');
  const allowed = resource && (resource.status === 'approved' || req.user.role === 'admin' ||
    String(resource.teacherId) === req.user.id);
  if (!allowed || !resource.fileData) throw new HttpError(404, 'File not found');
  if (req.user.role === 'student') await Resource.updateOne({ _id: resource._id }, { $inc: { downloads: 1 } });
  res.type(resource.fileName);
  res.set('X-Content-Type-Options', 'nosniff');
  res.attachment(resource.fileName);
  res.send(resource.fileData);
}));

module.exports = router;
