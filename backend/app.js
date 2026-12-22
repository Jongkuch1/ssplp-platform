// The Express app, shared by server.js (Render, local, Docker) and api/index.js (Vercel).
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const path = require('path');
const metrics = require('./services/metrics');

const app = express();

// Render and Vercel sit one proxy in front, so req.ip is the visitor's address.
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(cors());

app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
}, metrics.track);
// Lesson files arrive as base64, so that route takes larger bodies than the rest.
app.use('/api/resources', express.json({ limit: '4.5mb' }));
app.use(express.json({ limit: '2mb' }));

app.get('/api', (req, res) => {
  res.json({
    message: 'South Sudan Personalized Learning Platform API',
    status: 'online',
    version: '1.0.0',
    documentation: 'https://github.com/Jongkuch1/ssplp-platform'
  });
});

app.get('/api/health', (req, res) => {
  const connected = mongoose.connection.readyState === 1;
  res.status(connected ? 200 : 503).json({
    status: connected ? 'OK' : 'DATABASE_UNAVAILABLE',
    message: connected ? 'SSPLP Backend Running' : 'The server is running but cannot reach the database'
  });
});

app.use('/api', (req, res, next) =>
  mongoose.connection.readyState === 0 || !process.env.JWT_SECRET
    ? res.status(503).json({ message: 'The server is not connected to its database yet. Try again shortly.' })
    : next());

for (const name of ['auth', 'sync', 'users', 'courses', 'quizzes', 'assignments', 'resources', 'notifications',
  'meetings', 'messages', 'adaptive', 'reports', 'learning', 'ai']) {
  app.use(`/api/${name}`, require(`./routes/${name}`));
}

app.use('/api', (req, res) => res.status(404).json({ message: 'API endpoint not found' }));

// The site itself. Vercel serves these files on its own.
const root = path.join(__dirname, '..');
app.use('/student', express.static(path.join(root, 'frontend/student-dashboard')));
app.use('/teacher', express.static(path.join(root, 'frontend/teacher-dashboard')));
app.use('/admin', express.static(path.join(root, 'frontend/admin-dashboard')));
app.use('/', express.static(path.join(root, 'public')));
app.use((req, res) => res.status(404).send('Page not found. <a href="/">Go to the home page</a>'));

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const status = error.status || (['ValidationError', 'CastError'].includes(error.name) ? 400 : 500);
  if (status >= 500) console.error(`${req.method} ${req.path}`, error);
  const message = error.type === 'entity.too.large' ? 'That is too large to send'
    : status >= 500 ? 'Server error' : error.message;
  res.status(status).json({ message });
});

module.exports = app;
