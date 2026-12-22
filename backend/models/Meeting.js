const mongoose = require('mongoose');

const meetingSchema = new mongoose.Schema({
  teacherId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  teacherName: { type: String, required: true },
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  studentEmail: String,
  students: [{
    _id: false,
    id: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    name: String,
    email: String
  }],
  title: { type: String, required: true },
  subject: { type: String, required: true },
  type: { type: String, enum: ['Individual', 'Group', 'individual', 'group'], default: 'individual' },
  datetime: { type: Date, required: true },
  duration: { type: Number, default: 60 },
  meetLink: String,
  description: String,
  status: { type: String, enum: ['requested', 'scheduled', 'completed', 'cancelled'], default: 'scheduled' },
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Meeting', meetingSchema);
