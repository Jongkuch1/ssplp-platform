const mongoose = require('mongoose');

const resourceSchema = new mongoose.Schema({
  title: { type: String, required: true, maxlength: 300 },
  subject: { type: String, required: true },
  grade: String,
  type: { type: String, required: true },
  description: { type: String, maxlength: 5000 },
  teacherId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  fileName: String,
  mimeType: String,
  size: { type: Number, default: 0 },
  // Left out of every query unless asked for, so lists stay small.
  fileData: { type: Buffer, select: false },
  downloads: { type: Number, default: 0 },
  status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
  rejectionReason: String,
  uploadedAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Resource', resourceSchema);
