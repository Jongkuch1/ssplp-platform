// What each role may read and change. The pages load everything through
// loadFor() and save through applyChange(), so permissions live in one place.
const mongoose = require('mongoose');
const User = require('../models/User');
const Course = require('../models/Course');
const Quiz = require('../models/Quiz');
const Assignment = require('../models/Assignment');
const QuizAttempt = require('../models/QuizAttempt');
const Submission = require('../models/Submission');
const Resource = require('../models/Resource');
const ResourceAccess = require('../models/ResourceAccess');
const Meeting = require('../models/Meeting');
const Message = require('../models/Message');
const AuditLog = require('../models/AuditLog');
const Setting = require('../models/Setting');
const { HttpError, requireId, pick, audit } = require('../utils');
const metrics = require('./metrics');

const CONTENT = { courses: Course, quizzes: Quiz, assignments: Assignment };
const id = value => (value ? String(value._id || value) : undefined);

// ---------- Shapes the pages expect ----------

// The pages say "active" where the database says "approved".
const toPage = status => (status === 'approved' ? 'active' : status);
const toDatabase = status => (status === 'active' ? 'approved' : status);

const presentUser = u => ({
  id: id(u), name: u.name, email: u.email, role: u.role, status: u.status || 'active',
  grade: u.grade, subjects: u.subjects || [], profilePicture: u.profilePicture, profilePic: u.profilePicture,
  phone: u.phone, bio: u.bio, lastActive: u.lastActive, createdAt: u.createdAt
});

const presentContent = doc => {
  const { _id, __v, teacherId, status, ...rest } = doc;
  return { ...rest, id: id(_id), teacherId: id(teacherId), status: toPage(status) };
};

// Students get the questions without the answers; the server marks the quiz.
const hideAnswers = quiz => ({
  ...quiz,
  questions: (quiz.questions || []).map(({ correctAnswer, ...question }) => question)
});

const presentAttempt = (a, quiz) => ({
  id: id(a), quizId: id(a.quizId), studentId: id(a.userId), score: a.score,
  correctAnswers: a.totalPoints, totalQuestions: a.maxPoints,
  subject: quiz?.subject, title: quiz?.title, completedAt: a.completedAt || a.createdAt
});

const presentSubmission = (s, student, assignment) => ({
  id: id(s), assignmentId: id(s.assignmentId), studentId: id(s.studentId), answer: s.answer, status: s.status,
  grade: s.grade, comments: s.comments, submittedAt: s.submittedAt, gradedAt: s.gradedAt,
  studentName: student?.name, assignmentTitle: assignment?.title, totalPoints: assignment?.totalPoints || 100
});

const presentResource = r => ({
  id: id(r), title: r.title, subject: r.subject, grade: r.grade, type: r.type, description: r.description,
  teacherId: id(r.teacherId), uploadedBy: id(r.teacherId), name: r.fileName, fileName: r.fileName, size: r.size || 0,
  downloads: r.downloads, status: r.status === 'pending' ? 'pending_approval' : r.status,
  rejectionReason: r.rejectionReason, uploadedAt: r.uploadedAt
});

const presentMeeting = m => ({
  id: id(m), teacherId: id(m.teacherId), teacherName: m.teacherName, title: m.title, subject: m.subject,
  datetime: m.datetime, duration: m.duration, type: String(m.type).toLowerCase(), description: m.description,
  meetLink: m.meetLink || '', status: m.status,
  students: m.students?.length
    ? m.students.map(s => ({ id: id(s.id), name: s.name, email: s.email }))
    : m.studentId || m.studentEmail ? [{ id: id(m.studentId), name: '', email: m.studentEmail }] : []
});

// One entry per student, which is what the dashboards list.
const toBookings = meeting => meeting.students.map(s => ({
  ...meeting, students: undefined, meetingId: meeting.id, id: `${meeting.id}-${s.id || s.email}`,
  studentId: s.id, studentName: s.name, studentEmail: s.email
}));

const presentMessage = m => ({
  id: id(m), from: id(m.from), to: id(m.to), text: m.text, read: m.read, timestamp: new Date(m.timestamp).getTime()
});

// ---------- Reading ----------

const meetingsOf = user => user.role === 'teacher'
  ? { teacherId: user._id }
  : { $or: [{ 'students.id': user._id }, { studentId: user._id }, { studentEmail: user.email }] };

async function loadFor(user) {
  const { role, _id: me } = user;
  const isStudent = role === 'student';
  const isAdmin = role === 'admin';
  const visible = isAdmin ? {} : isStudent ? { status: 'approved' } : { $or: [{ status: 'approved' }, { teacherId: me }] };

  const [users, courses, quizzes, assignments, attempts, submissions, resources, access, meetings, messages] =
    await Promise.all([
      User.find(isAdmin ? {} : isStudent
        ? { $or: [{ _id: me }, { role: 'teacher', status: { $ne: 'inactive' } }] }
        : { $or: [{ _id: me }, { role: { $in: ['student', 'teacher'] } }] }).select('-password').lean(),
      Course.find(visible).lean(),
      Quiz.find(visible).lean(),
      Assignment.find(visible).lean(),
      QuizAttempt.find({ status: 'completed', ...(isStudent && { userId: me }) }).sort({ completedAt: 1 }).lean(),
      Submission.find(isStudent ? { studentId: me } : {}).sort({ submittedAt: 1 }).lean(),
      Resource.find(visible).lean(),
      ResourceAccess.find(isStudent ? { studentId: me } : {}).lean(),
      Meeting.find(isAdmin ? {} : meetingsOf(user)).lean(),
      Message.find({ $or: [{ from: me }, { to: me }] }).sort({ timestamp: -1 }).limit(1000).lean()
    ]);

  const usersById = new Map(users.map(u => [id(u), u]));
  const assignmentsById = new Map(assignments.map(a => [id(a), a]));

  // An attempt can point at a quiz this person can no longer see.
  const quizzesById = new Map(quizzes.map(q => [id(q), q]));
  const missing = [...new Set(attempts.map(a => id(a.quizId)))].filter(q => q && !quizzesById.has(q));
  if (missing.length) {
    const others = await Quiz.find({ _id: { $in: missing } }).select('title subject').lean();
    others.forEach(q => quizzesById.set(id(q), q));
  }

  const scheduled = meetings.map(presentMeeting);
  const data = {
    me: presentUser(user.account || usersById.get(user.id)),
    users: users.map(u => {
      const person = presentUser(u);
      // Students need a teacher's name and email to write to them, not more.
      return isStudent && person.id !== user.id
        ? pick(person, ['id', 'name', 'email', 'role', 'status', 'subjects', 'profilePicture', 'profilePic'])
        : person;
    }),
    courses: courses.map(presentContent),
    quizzes: quizzes.map(presentContent).map(q => (isStudent ? hideAnswers(q) : q)),
    assignments: assignments.map(presentContent),
    quizAttempts: attempts.map(a => presentAttempt(a, quizzesById.get(id(a.quizId)))),
    submissions: submissions
      .filter(s => role !== 'teacher' || id(assignmentsById.get(id(s.assignmentId))?.teacherId) === user.id)
      .map(s => presentSubmission(s, usersById.get(id(s.studentId)), assignmentsById.get(id(s.assignmentId)))),
    resources: resources.map(presentResource),
    resourceAccess: access.map(a => ({
      id: id(a), studentId: id(a.studentId), resourceId: id(a.resourceId), accessedAt: a.accessedAt, timeSpent: a.timeSpent
    })),
    scheduledMeetings: scheduled,
    bookings: scheduled.filter(m => m.status !== 'cancelled').flatMap(toBookings)
      .filter(b => !isStudent || b.studentId === user.id || b.studentEmail === user.email),
    messages: messages.reverse().map(presentMessage)
  };

  if (isAdmin) {
    const [logs, settings] = await Promise.all([
      AuditLog.find().sort({ timestamp: -1 }).limit(500).lean(),
      Setting.findById('system').lean()
    ]);
    data.auditLogs = logs.map(l => ({
      id: id(l), action: l.action, user: l.user || '', ip: l.ip || '', details: l.details || {},
      timestamp: new Date(l.timestamp).getTime()
    }));
    const { _id, __v, ...values } = settings || new Setting().toObject();
    data.systemSettings = values;
    data.metrics = metrics.summary();
  }
  return data;
}

// ---------- Writing ----------

const need = (user, ...roles) => {
  if (!roles.includes(user.role)) throw new HttpError(403, 'You do not have permission to do this');
};

const httpsLink = link => {
  if (!link) return '';
  if (!/^https:\/\/[^\s"'<>]+$/i.test(link)) throw new HttpError(400, 'The meeting link must start with https://');
  return String(link).slice(0, 500);
};

// Drops anything a page adds to a question beyond what is stored.
const cleanQuiz = quiz => ({
  ...quiz,
  ...(Array.isArray(quiz.questions) && {
    questions: quiz.questions.map(q => pick(q || {}, ['question', 'options', 'correctAnswer']))
  })
});

const isPicture = value => /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(value);

const CONTENT_FIELDS = {
  courses: ['title', 'subject', 'grade', 'description', 'modules'],
  quizzes: ['title', 'subject', 'grade', 'timeLimit', 'questions'],
  assignments: ['title', 'subject', 'grade', 'description', 'instructions', 'dueDate', 'totalPoints', 'questions']
};

function checkQuiz(quiz) {
  if (!Array.isArray(quiz.questions) || !quiz.questions.length) throw new HttpError(400, 'Add at least one question');
  for (const q of quiz.questions) {
    const keys = Object.keys(q.options || {});
    if (!q.question || keys.length < 2 || !keys.includes(String(q.correctAnswer))) {
      throw new HttpError(400, 'Every question needs text, options and a correct answer');
    }
  }
}

const writers = {
  async content(req, collection, doc) {
    const { user } = req;
    const Model = CONTENT[collection];
    const _id = requireId(doc.id);
    need(user, 'teacher', 'admin');
    const existing = await Model.findById(_id);

    if (existing) {
      if (user.role === 'admin') {
        const status = toDatabase(doc.status);
        if (status !== existing.status) {
          existing.status = status;
          await existing.save();
          await audit(req, status === 'approved' ? 'content_approved' : 'content_rejected',
            { type: collection, title: existing.title });
        }
        return;
      }
      if (id(existing.teacherId) !== user.id) throw new HttpError(403, 'You can only change your own content');
      // Leave an unchanged item alone, so saving a list never undoes an approval.
      const next = pick(doc, CONTENT_FIELDS[collection]);
      if (collection === 'quizzes') checkQuiz(next);
      existing.set(collection === 'quizzes' ? cleanQuiz(next) : next);
      if (!existing.isModified()) return;
      existing.status = 'pending';
      await existing.save();
      return;
    }

    const fresh = pick(doc, CONTENT_FIELDS[collection]);
    if (collection === 'quizzes') checkQuiz(fresh);
    await Model.create({
      ...(collection === 'quizzes' ? cleanQuiz(fresh) : fresh), _id, teacherId: user._id, status: user.role === 'admin' ? 'approved' : 'pending'
    });
  },

  async users(req, doc) {
    const { user } = req;
    const target = await User.findById(requireId(doc.id));
    if (!target) throw new HttpError(404, 'User not found');
    const self = id(target) === user.id;
    if (!self) need(user, 'admin');

    const changes = pick(doc, ['name', 'phone', 'bio']);
    const picture = doc.profilePicture || doc.profilePic;
    if (picture && picture !== target.profilePicture) {
      if (!isPicture(picture) || picture.length > 100000) throw new HttpError(400, 'Use a PNG or JPG picture under 70 KB');
      changes.profilePicture = picture;
    }
    if (user.role === 'admin') {
      Object.assign(changes, pick(doc, ['subjects', 'grade', 'role', 'status']));
      if (self && ((changes.role && changes.role !== 'admin') || changes.status === 'inactive')) {
        throw new HttpError(400, 'You cannot remove your own administrator access');
      }
    }
    target.set(changes);
    const changed = target.modifiedPaths().filter(p => p !== 'profilePicture');
    await target.save();
    if (!self && changed.length) {
      await audit(req, target.status === 'inactive' && changed.includes('status') ? 'user_deactivated' : 'user_updated',
        { email: target.email, changed });
    }
  },

  async quizAttempts(req, doc) {
    const { user } = req;
    need(user, 'student');
    const _id = requireId(doc.id);
    const quizId = requireId(doc.quizId, 'quiz');
    const earlier = await QuizAttempt.findOne({ userId: user._id, quizId, status: 'completed' }).lean();
    const quiz = await Quiz.findOne({ _id: quizId, status: 'approved' }).lean();
    if (earlier) {
      if (id(earlier) === doc.id) return presentAttempt(earlier, quiz); // a retry of the same save
      throw new HttpError(409, 'You have already taken this quiz');
    }
    if (!quiz) throw new HttpError(404, 'This quiz is no longer available');

    const given = doc.answers || {};
    const answers = quiz.questions.map((q, i) => {
      const isCorrect = given[i] !== undefined && String(given[i]) === String(q.correctAnswer);
      return { questionId: q._id, selectedAnswer: String(given[i] ?? ''), isCorrect, pointsEarned: isCorrect ? 1 : 0 };
    });
    const correct = answers.filter(a => a.isCorrect).length;
    const score = answers.length ? Math.round((correct / answers.length) * 100) : 0;
    const attempt = await QuizAttempt.create({
      _id, userId: user._id, quizId, answers, score, totalPoints: correct, maxPoints: answers.length,
      timeSpent: Math.max(0, Math.min(Number(doc.timeSpent) || 0, 600)),
      completedAt: new Date(), status: 'completed', passed: score >= 50
    });
    return presentAttempt(attempt, quiz);
  },

  async submissions(req, doc) {
    const { user } = req;
    const _id = requireId(doc.id);
    if (user.role === 'student') {
      if (await Submission.exists({ _id, studentId: user._id })) return;
      const assignmentId = requireId(doc.assignmentId, 'assignment');
      const assignment = await Assignment.findOne({ _id: assignmentId, status: 'approved' });
      if (!assignment) throw new HttpError(404, 'This assignment is no longer available');
      if (await Submission.exists({ assignmentId, studentId: user._id })) {
        throw new HttpError(409, 'You have already submitted this assignment');
      }
      await Submission.create({ _id, assignmentId, studentId: user._id, answer: doc.answer });
      return;
    }
    const submission = await Submission.findById(_id);
    if (!submission) throw new HttpError(404, 'Submission not found');
    const assignment = await Assignment.findById(submission.assignmentId);
    if (user.role !== 'admin' && id(assignment?.teacherId) !== user.id) {
      throw new HttpError(403, 'You can only grade your own assignments');
    }
    if (doc.status !== 'graded') return;
    const grade = Number(doc.grade);
    const most = assignment?.totalPoints || 100;
    if (doc.grade === null || doc.grade === '' || !(grade >= 0 && grade <= most)) {
      throw new HttpError(400, `The grade must be between 0 and ${most}`);
    }
    submission.set({ grade, comments: doc.comments, status: 'graded', gradedAt: new Date() });
    await submission.save();
  },

  async resources(req, doc) {
    const { user } = req;
    need(user, 'teacher', 'admin');
    const resource = await Resource.findById(requireId(doc.id));
    if (!resource) throw new HttpError(404, 'Resource not found');
    const status = doc.status === 'pending_approval' ? 'pending' : toDatabase(doc.status);
    if (status === resource.status) return;
    need(user, 'admin');
    resource.set({ status, rejectionReason: status === 'rejected' ? doc.rejectionReason : undefined });
    await resource.save();
    await audit(req, status === 'approved' ? 'content_approved' : 'content_rejected',
      { type: 'resource', title: resource.title });
  },

  async resourceAccess(req, doc) {
    need(req.user, 'student');
    const _id = requireId(doc.id);
    const resourceId = requireId(doc.resourceId, 'resource');
    const timeSpent = Math.max(0, Math.min(Math.round(Number(doc.timeSpent) || 0), 240));
    const existing = await ResourceAccess.findById(_id);
    if (existing) {
      if (id(existing.studentId) !== req.user.id) throw new HttpError(403, 'You do not have permission to do this');
      existing.timeSpent = timeSpent;
      await existing.save();
      return;
    }
    if (!(await Resource.exists({ _id: resourceId, status: 'approved' }))) throw new HttpError(404, 'Resource not found');
    await ResourceAccess.create({ _id, studentId: req.user._id, resourceId, timeSpent });
  },

  async scheduledMeetings(req, doc) {
    const { user } = req;
    const _id = requireId(doc.id);
    const existing = await Meeting.findById(_id);
    const when = new Date(doc.datetime);
    if (Number.isNaN(when.getTime())) throw new HttpError(400, 'Choose a date and time');
    const common = {
      title: doc.title, subject: doc.subject, datetime: when, duration: Number(doc.duration) || 60,
      type: String(doc.type || 'individual').toLowerCase(), description: doc.description
    };

    if (user.role === 'student') {
      // A student asks for a session; the teacher confirms it with a link.
      if (existing) {
        const mine = existing.students.length === 1 && id(existing.students[0].id) === user.id;
        if (!mine || doc.status !== 'cancelled') throw new HttpError(403, 'Only the teacher can change this session');
        existing.status = 'cancelled';
        await existing.save();
        return;
      }
      const teacher = await User.findOne({ _id: requireId(doc.teacherId, 'teacher'), role: 'teacher', status: { $ne: 'inactive' } });
      if (!teacher) throw new HttpError(404, 'Teacher not found');
      if (when < new Date()) throw new HttpError(400, 'Choose a time in the future');
      await Meeting.create({
        ...common, _id, teacherId: teacher._id, teacherName: teacher.name, status: 'requested',
        students: [{ id: user._id, name: user.name, email: user.email }]
      });
      return;
    }

    need(user, 'teacher');
    if (existing && id(existing.teacherId) !== user.id) throw new HttpError(403, 'You can only change your own sessions');
    const status = ['scheduled', 'completed', 'cancelled'].includes(doc.status) ? doc.status : existing?.status || 'scheduled';
    const changes = { ...common, status, meetLink: httpsLink(doc.meetLink) };
    if (existing) {
      existing.set(changes);
      await existing.save();
      return;
    }
    const ids = [...new Set((doc.students || []).map(s => String(s.id)))].map(s => requireId(s, 'student'));
    const students = await User.find({ _id: { $in: ids }, role: 'student' });
    if (!students.length) throw new HttpError(400, 'Choose at least one student');
    await Meeting.create({
      ...changes, _id, teacherId: user._id, teacherName: user.name,
      students: students.map(s => ({ id: s._id, name: s.name, email: s.email }))
    });
  },

  async messages(req, doc) {
    const { user } = req;
    const _id = requireId(doc.id);
    const existing = await Message.findById(_id);
    if (existing) {
      if (id(existing.to) === user.id && doc.read && !existing.read) {
        existing.read = true;
        await existing.save();
      }
      return;
    }
    const text = String(doc.text || '').trim();
    if (!text) throw new HttpError(400, 'Write a message first');
    const to = await User.findById(requireId(doc.to, 'recipient'));
    if (!to || (user.role === 'student' && to.role === 'student')) throw new HttpError(404, 'Recipient not found');
    await Message.create({ _id, from: user._id, to: to._id, text });
  }
};

const removers = {
  async content(req, collection, docId) {
    const Model = CONTENT[collection] || Resource;
    const doc = await Model.findById(requireId(docId));
    if (!doc) return;
    need(req.user, 'teacher', 'admin');
    if (req.user.role !== 'admin' && id(doc.teacherId) !== req.user.id) {
      throw new HttpError(403, 'You can only delete your own content');
    }
    await doc.deleteOne();
    await audit(req, 'content_deleted', { type: collection, title: doc.title });
  }
};

async function applyChange(req, { collection, op, doc }) {
  if (!doc || typeof doc !== 'object') throw new HttpError(400, 'Nothing to save');
  const isContent = Object.hasOwn(CONTENT, collection);
  if (op === 'delete') {
    if (!isContent && collection !== 'resources') throw new HttpError(400, 'This cannot be deleted');
    return removers.content(req, collection, doc.id);
  }
  if (isContent) return writers.content(req, collection, doc);
  if (collection === 'content' || !Object.hasOwn(writers, collection)) throw new HttpError(400, 'Unknown collection');
  return writers[collection](req, doc);
}

module.exports = {
  loadFor, applyChange, presentUser, presentContent, presentMeeting, presentMessage, presentResource,
  presentSubmission, hideAnswers, toDatabase
};
