const mongoose = require('mongoose');
const LearningModule = require('../models/LearningModule');
const Quiz = require('../models/Quiz');
const Progress = require('../models/Progress');
const QuizAttempt = require('../models/QuizAttempt');
const { loadFor, applyChange, presentContent } = require('../services/platform');

function fail(res, error, message) {
  const status = error.status || (['ValidationError', 'CastError'].includes(error.name) ? 400 : 500);
  if (status === 500) console.error(message, error);
  res.status(status).json({ message: status === 500 ? message : error.message });
}

// Get all learning modules
const getLearningModules = async (req, res) => {
  try {
    const { subject, grade } = req.query;
    const filter = { isActive: true };
    
    if (subject) filter.subject = subject;
    if (grade) filter.grade = grade;

    const modules = await LearningModule.find(filter)
      .populate('createdBy', 'name')
      .sort({ createdAt: -1 });
    
    res.json(modules);
  } catch (error) {
    fail(res, error, 'Error fetching learning modules');
  }
};

// Get modules by subject
const getModulesBySubject = async (req, res) => {
  try {
    const { subject } = req.params;
    const modules = await LearningModule.find({ subject, isActive: true })
      .populate('createdBy', 'name')
      .sort({ createdAt: -1 });
    
    res.json(modules);
  } catch (error) {
    fail(res, error, 'Error fetching modules by subject');
  }
};

// Create learning module (teachers only)
const createLearningModule = async (req, res) => {
  try {
    const { title, description, content, subject, grade, difficulty, estimatedDuration, objectives, resources } = req.body;
    
    if (req.user.role !== 'teacher' && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Only teachers and administrators can create modules' });
    }

    const module = await LearningModule.create({
      title,
      description,
      content,
      subject,
      grade,
      difficulty,
      estimatedDuration,
      objectives,
      resources,
      createdBy: req.user._id
    });

    await module.populate('createdBy', 'name');
    res.status(201).json(module);
  } catch (error) {
    fail(res, error, 'Error creating learning module');
  }
};

// Get quizzes the signed-in person may see
const getQuizzes = async (req, res) => {
  try {
    const { subject, grade } = req.query;
    const { quizzes } = await loadFor({ ...req.user, account: req.account });
    res.json(quizzes.filter(q => (!subject || q.subject === subject) && (!grade || q.grade === grade)));
  } catch (error) {
    fail(res, error, 'Error fetching quizzes');
  }
};

// Create quiz (teachers and admins); it waits for approval unless an admin made it
const createQuiz = async (req, res) => {
  try {
    const id = String(new mongoose.Types.ObjectId());
    await applyChange(req, { collection: 'quizzes', op: 'save', doc: { ...req.body, id } });
    res.status(201).json(presentContent(await Quiz.findById(id).lean()));
  } catch (error) {
    fail(res, error, 'Error creating quiz');
  }
};

// Get student progress
const getProgress = async (req, res) => {
  try {
    const progress = await Progress.find({ userId: req.user._id })
      .populate('moduleId', 'title subject grade')
      .sort({ lastAccessed: -1 });
    
    res.json(progress);
  } catch (error) {
    fail(res, error, 'Error fetching progress');
  }
};

// Update progress
const updateProgress = async (req, res) => {
  try {
    const { moduleId, progressPercentage, timeSpent, status } = req.body;
    
    let progress = await Progress.findOne({ userId: req.user._id, moduleId });
    
    if (!progress) {
      progress = new Progress({ userId: req.user._id, moduleId });
    }
    
    if (progressPercentage !== undefined) progress.progressPercentage = progressPercentage;
    if (timeSpent !== undefined) progress.timeSpent += timeSpent;
    if (status) progress.status = status;
    
    progress.lastAccessed = new Date();
    if (status === 'completed') progress.completedAt = new Date();
    
    await progress.save();
    await progress.populate('moduleId', 'title subject grade');
    
    res.json(progress);
  } catch (error) {
    fail(res, error, 'Error updating progress');
  }
};

// Submit quiz attempt; the server marks it
const submitQuizAttempt = async (req, res) => {
  try {
    const id = String(new mongoose.Types.ObjectId());
    res.status(201).json(await applyChange(req, { collection: 'quizAttempts', op: 'save', doc: { ...req.body, id } }));
  } catch (error) {
    fail(res, error, 'Error submitting quiz attempt');
  }
};

// Get quiz attempts
const getQuizAttempts = async (req, res) => {
  try {
    const attempts = await QuizAttempt.find({ userId: req.user._id })
      .populate('quizId', 'title subject grade')
      .sort({ createdAt: -1 });

    res.json(attempts);
  } catch (error) {
    fail(res, error, 'Error fetching quiz attempts');
  }
};

module.exports = {
  getLearningModules,
  getModulesBySubject,
  createLearningModule,
  getQuizzes,
  createQuiz,
  getProgress,
  updateProgress,
  submitQuizAttempt,
  getQuizAttempts
};