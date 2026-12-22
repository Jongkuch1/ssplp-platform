const mongoose = require('mongoose');

// One document holds the platform settings.
const settingSchema = new mongoose.Schema({
  _id: { type: String, default: 'system' },
  smsProvider: { type: String, default: 'twilio' },
  emailProvider: { type: String, default: 'sendgrid' },
  notificationsEnabled: { type: Boolean, default: true },
  encryptionEnabled: { type: Boolean, default: true },
  maxLoginAttempts: { type: Number, min: 1, max: 50, default: 5 },
  sessionTimeout: { type: Number, min: 60000, default: 3600000 }
});

module.exports = mongoose.model('Setting', settingSchema);
