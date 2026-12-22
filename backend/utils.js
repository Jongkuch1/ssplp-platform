const mongoose = require('mongoose');
const AuditLog = require('./models/AuditLog');

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Lets async route handlers throw; app.js turns the error into a response.
const handle = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const isId = value => typeof value === 'string' && /^[a-f0-9]{24}$/i.test(value);

function requireId(value, label = 'id') {
  if (!isId(value)) throw new HttpError(400, `Invalid ${label}`);
  return new mongoose.Types.ObjectId(value);
}

const pick = (source, keys) =>
  Object.fromEntries(keys.filter(k => source[k] !== undefined).map(k => [k, source[k]]));

// A failed log entry must not fail the action it describes.
async function audit(req, action, details = {}, user) {
  try {
    await AuditLog.create({ action, details, user: user || req.user?.email, ip: req.ip });
  } catch (error) {
    console.error('Audit log error:', error.message);
  }
}

module.exports = { HttpError, handle, isId, requireId, pick, audit };
