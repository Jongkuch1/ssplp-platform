const mongoose = require('mongoose');

const resourceAccessSchema = new mongoose.Schema({
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  resourceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Resource', required: true },
  accessedAt: { type: Date, default: Date.now },
  timeSpent: { type: Number, min: 0, max: 240, default: 0 } // minutes
});

module.exports = mongoose.model('ResourceAccess', resourceAccessSchema);
