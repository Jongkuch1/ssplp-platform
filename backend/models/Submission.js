const mongoose = require('mongoose');

const submissionSchema = new mongoose.Schema({
  assignmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Assignment', required: true, index: true },
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  answer: { type: String, required: true, maxlength: 20000 },
  status: { type: String, enum: ['submitted', 'graded'], default: 'submitted' },
  grade: { type: Number, min: 0 },
  comments: { type: String, maxlength: 5000 },
  gradedAt: Date,
  submittedAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Submission', submissionSchema);
