// Adds sample lessons, a quiz and an assignment from the demo teacher.
// It never deletes anything, and skips items that are already there.
// Run createDemoAccounts.js first.
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const mongoose = require('mongoose');
const User = require('../models/User');
const Course = require('../models/Course');
const Quiz = require('../models/Quiz');
const Assignment = require('../models/Assignment');

async function add(Model, doc) {
  if (await Model.exists({ title: doc.title })) return console.log(`Already there: ${doc.title}`);
  await Model.create({ ...doc, status: 'approved' });
  console.log(`✅ Added: ${doc.title}`);
}

async function run() {
  await mongoose.connect(process.env.MONGODB_URI);
  const teacher = await User.findOne({ email: 'teacher@ssplp.org' });
  if (!teacher) throw new Error('Run createDemoAccounts.js first');
  const teacherId = teacher._id;

  await add(Course, {
    title: 'Introduction to Algebra', subject: 'Mathematics', grade: '10', teacherId,
    description: 'Learn the fundamentals of algebraic expressions and equations.',
    modules: [
      {
        title: 'Using letters for numbers', description: 'What a variable is',
        content: 'A variable is a letter that stands for a number we do not know yet.\n\nIn x + 5 = 15, the letter x stands for the number that makes the statement true. Here x = 10, because 10 + 5 = 15.'
      },
      {
        title: 'Solving simple equations', description: 'Keep both sides balanced',
        content: 'Whatever you do to one side of an equation, do to the other.\n\nExample: 2x + 5 = 15\nTake 5 from both sides: 2x = 10\nDivide both sides by 2: x = 5'
      }
    ]
  });
  await add(Quiz, {
    title: 'Algebra Basics Quiz', subject: 'Mathematics', grade: '10', teacherId, timeLimit: 15,
    questions: [
      { question: 'What is the value of x in 2x + 5 = 15?', options: { A: '5', B: '10', C: '7.5', D: '2.5' }, correctAnswer: 'A' },
      { question: 'Simplify: 3x + 2x - x', options: { A: '5x', B: '4x', C: '6x', D: '2x' }, correctAnswer: 'B' }
    ]
  });
  await add(Assignment, {
    title: 'Algebra Problem Set', subject: 'Mathematics', grade: '10', teacherId, totalPoints: 20,
    instructions: 'Solve 3x - 4 = 11 and show each step.', dueDate: new Date(Date.now() + 14 * 86400000)
  });
}

run()
  .then(() => process.exit(0))
  .catch(error => {
    console.error('❌ Error adding sample content:', error.message);
    process.exit(1);
  });
