const mongoose = require('mongoose');

const quizSchema = new mongoose.Schema({
  title: { type: String, required: true },
  subject: { type: String, required: true },
  grade: String,
  teacherId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  questions: [{
    question: String,
    // Either { A: '...', B: '...' } with correctAnswer 'A', or a list with an index.
    options: mongoose.Schema.Types.Mixed,
    correctAnswer: mongoose.Schema.Types.Mixed
  }],
  timeLimit: Number,
  status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Quiz', quizSchema);
