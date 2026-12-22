const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const User = require('../models/User');
const { HttpError } = require('../utils');

const ROLES = ['student', 'teacher', 'admin'];
const MIN_PASSWORD = 6;

const cleanEmail = email => String(email).trim().toLowerCase();

// Accounts made before emails were lowercased may hold capitals.
async function findByEmail(email) {
  const typed = String(email).trim();
  return (await User.findOne({ email: typed })) || User.findOne({ email: cleanEmail(typed) });
}

async function createAccount({ name, email, password, role, grade, subjects }) {
  if (![name, email, password, role].every(v => typeof v === 'string' && v.trim())) {
    throw new HttpError(400, 'Name, email, password, and role are required');
  }
  if (!ROLES.includes(role)) throw new HttpError(400, 'Unknown role');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) throw new HttpError(400, 'Enter a valid email address');
  if (password.length < MIN_PASSWORD) {
    throw new HttpError(400, `Password must be at least ${MIN_PASSWORD} characters`);
  }
  if (await findByEmail(email)) throw new HttpError(400, 'Email already registered');

  try {
    return await User.create({
      name: name.trim().slice(0, 120),
      email: cleanEmail(email),
      password: await bcrypt.hash(password, 10),
      role,
      grade: role === 'student' && grade ? String(grade) : undefined,
      subjects: Array.isArray(subjects) ? subjects.map(String) : undefined
    });
  } catch (error) {
    if (error.code === 11000) throw new HttpError(400, 'Email already registered');
    throw error;
  }
}

const temporaryPassword = () => crypto.randomBytes(6).toString('base64url');

module.exports = { ROLES, findByEmail, createAccount, temporaryPassword };
