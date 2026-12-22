// Vercel serverless entry point. The app itself is in backend/app.js.
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../backend/.env') });
// The backend's own copy: a second copy of mongoose would have its own, unconnected state.
const mongoose = require('../backend/node_modules/mongoose');
const app = require('../backend/app');

let connecting = null;

function connect() {
  if (mongoose.connection.readyState === 1) return Promise.resolve();
  connecting ||= mongoose.connect(process.env.MONGODB_URI, {
    serverSelectionTimeoutMS: 8000,
    maxPoolSize: 10
  }).finally(() => { connecting = null; });
  return connecting;
}

module.exports = async (req, res) => {
  const missing = ['MONGODB_URI', 'JWT_SECRET'].filter(name => !process.env[name]);
  if (missing.length) {
    console.error('Missing environment variables:', missing.join(', '));
    return res.status(500).json({ message: 'The server is not configured yet. See VERCEL_SETUP.md.' });
  }
  try {
    await connect();
  } catch (error) {
    console.error('Database connection error:', error.message);
    return res.status(503).json({ message: 'The database cannot be reached. Please try again.' });
  }
  return app(req, res);
};
