const jwt = require('jsonwebtoken');
const User = require('../models/User');

// The account is read on every request, so a role change or a deactivation
// takes effect at once instead of when the seven-day token runs out.
async function authenticateToken(req, res, next) {
  const token = req.header('Authorization')?.replace('Bearer ', '');
  if (!token) {
    return res.status(401).json({ message: 'No token, authorization denied' });
  }

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch (error) {
    return res.status(401).json({ message: 'Token is not valid' });
  }

  try {
    const user = await User.findById(decoded.id).select('-password');
    if (!user || user.status === 'inactive') {
      return res.status(401).json({ message: 'This account is not active' });
    }
    req.user = { id: String(user._id), _id: user._id, role: user.role, name: user.name, email: user.email };
    req.account = user;
    next();
  } catch (error) {
    next(error);
  }
}

const requireRole = (...roles) => (req, res, next) =>
  roles.includes(req.user.role) ? next() : res.status(403).json({ message: 'You do not have permission to do this' });

// The person themselves, or a teacher or admin.
const requireSelfOrStaff = param => (req, res, next) =>
  req.params[param] === req.user.id || req.user.role !== 'student'
    ? next()
    : res.status(403).json({ message: 'You do not have permission to see this' });

module.exports = authenticateToken;
module.exports.authenticateToken = authenticateToken;
module.exports.requireRole = requireRole;
module.exports.requireSelfOrStaff = requireSelfOrStaff;
