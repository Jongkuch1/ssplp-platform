// Creates the three demo accounts, or resets their passwords if they exist.
// Run from anywhere: node backend/scripts/createDemoAccounts.js
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const User = require('../models/User');

const PASSWORD = process.env.DEMO_PASSWORD || 'password123';

const accounts = [
  { name: 'Demo Student', email: 'student@ssplp.org', role: 'student', grade: '10', subjects: ['Mathematics', 'English', 'Physics'] },
  { name: 'Demo Teacher', email: 'teacher@ssplp.org', role: 'teacher', subjects: ['Mathematics', 'Physics', 'Chemistry'] },
  { name: 'Admin User', email: 'admin@ssplp.org', role: 'admin' }
];

async function run() {
  await mongoose.connect(process.env.MONGODB_URI);
  const password = await bcrypt.hash(PASSWORD, 10);
  for (const account of accounts) {
    // Updating keeps the account's id, so its quizzes and messages stay linked.
    await User.updateOne({ email: account.email }, { ...account, password, status: 'active' }, { upsert: true });
    console.log(`✅ ${account.role}: ${account.email}`);
  }
  console.log(process.env.DEMO_PASSWORD ? 'Password: the value of DEMO_PASSWORD' : `Password: ${PASSWORD}`);
}

run()
  .then(() => process.exit(0))
  .catch(error => {
    console.error('❌ Error creating demo accounts:', error.message);
    process.exit(1);
  });
