// Runs the API against a database made for the test and dropped afterwards.
//   MONGODB_TEST_URI=mongodb://127.0.0.1:27017/ssplp-test npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

process.env.JWT_SECRET ||= 'test-secret';
const uri = process.env.MONGODB_TEST_URI || 'mongodb://127.0.0.1:27017/ssplp-test';
if (!new URL(uri).pathname.includes('test')) throw new Error('The test database name must contain "test"');

const app = require('../app');
const { createAccount } = require('../services/accounts');

const newId = () => new mongoose.Types.ObjectId().toString();
const people = {};
let server, base;

async function call(path, { as, method = 'GET', body } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(as && { Authorization: `Bearer ${people[as].token}` }) },
    body: body && JSON.stringify(body)
  });
  const text = await response.text();
  return { status: response.status, body: text.startsWith('{') || text.startsWith('[') ? JSON.parse(text) : text };
}
const login = (email, password) => call('/auth/login', { method: 'POST', body: { email, password } });
const sync = async as => (await call('/sync', { as })).body;
const change = async (as, collection, doc, op = 'save') =>
  (await call('/sync', { as, method: 'POST', body: { changes: [{ collection, op, doc }] } })).body.results[0];

const quizId = newId();
const assignmentId = newId();
const submissionId = newId();

test.before(async () => {
  await mongoose.connect(uri);
  await mongoose.connection.dropDatabase();
  await createAccount({ name: 'Ada Admin', email: 'admin@test.org', password: 'secret1', role: 'admin' });
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}/api`;
  people.admin = (await login('admin@test.org', 'secret1')).body;
  for (const [key, role] of [['teacher', 'teacher'], ['other', 'teacher'], ['student', 'student'], ['friend', 'student']]) {
    people[key] = (await call('/auth/register', {
      method: 'POST', body: { name: key, email: `${key}@test.org`, password: 'secret1', role, grade: '10' }
    })).body;
  }
});

test.after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  server.close();
});

test('nobody can register as an administrator', async () => {
  const { status } = await call('/auth/register', {
    method: 'POST', body: { name: 'X', email: 'x@test.org', password: 'secret1', role: 'admin' }
  });
  assert.equal(status, 403);
});

test('data needs a valid sign-in', async () => {
  for (const path of ['/sync', '/users', '/courses', '/quizzes', '/messages', '/meetings', '/resources']) {
    assert.equal((await call(path)).status, 401, path);
  }
});

test('people can only change their own profile, and never their role', async () => {
  assert.equal((await change('student', 'users', { id: people.friend.user.id, name: 'Hacked' })).status, 403);
  await change('student', 'users', { id: people.student.user.id, name: 'Sara', role: 'admin' });
  const { me } = await sync('student');
  assert.equal(me.name, 'Sara');
  assert.equal(me.role, 'student');
});

test('content reaches students only after approval', async () => {
  const doc = { id: newId(), title: 'Algebra', subject: 'Mathematics', grade: '10', modules: [{ title: 'Sets', content: 'A set is...' }], status: 'active' };
  assert.equal((await change('student', 'courses', { ...doc, id: newId() })).status, 403);
  assert.ok((await change('teacher', 'courses', doc)).ok);
  assert.equal((await sync('student')).courses.length, 0);

  const [pending] = (await sync('admin')).courses;
  assert.equal(pending.status, 'pending');
  await change('teacher', 'courses', { ...pending, status: 'active' });
  assert.equal((await sync('student')).courses.length, 0, 'a teacher cannot approve their own course');

  await change('admin', 'courses', { ...pending, status: 'active' });
  const [course] = (await sync('student')).courses;
  assert.equal(course.modules[0].content, 'A set is...');

  assert.equal((await change('other', 'courses', { id: doc.id }, 'delete')).status, 403);
  assert.ok((await change('teacher', 'courses', { id: doc.id }, 'delete')).ok);
  assert.equal((await sync('student')).courses.length, 0);
});

test('the server marks quizzes, hides the answers and allows one attempt', async () => {
  const quiz = {
    id: quizId, title: 'Sums', subject: 'Mathematics', timeLimit: 10,
    questions: [
      { question: '1 + 1', options: { A: '2', B: '3' }, correctAnswer: 'A' },
      { question: '2 + 2', options: { A: '5', B: '4' }, correctAnswer: 'B' }
    ]
  };
  assert.ok((await change('teacher', 'quizzes', quiz)).ok);
  await change('admin', 'quizzes', { ...quiz, status: 'active' });

  const seen = (await sync('student')).quizzes[0];
  assert.equal(seen.questions.length, 2);
  assert.ok(!JSON.stringify(seen).includes('correctAnswer'));
  assert.ok(!JSON.stringify((await call('/quizzes', { as: 'student' })).body).includes('correctAnswer'));

  const attempt = { id: newId(), quizId, answers: { 0: 'A', 1: 'A' }, score: 100 };
  const { doc } = await change('student', 'quizAttempts', attempt);
  assert.equal(doc.score, 50);
  assert.ok((await change('student', 'quizAttempts', attempt)).ok, 'sending the same attempt twice is harmless');
  assert.equal((await change('student', 'quizAttempts', { ...attempt, id: newId() })).status, 409);
  assert.equal((await sync('student')).quizAttempts.length, 1);
  assert.equal((await sync('friend')).quizAttempts.length, 0);
});

test('assignments are submitted once and graded by their own teacher', async () => {
  const assignment = { id: assignmentId, title: 'Essay', subject: 'English', instructions: 'Write', totalPoints: 20, dueDate: new Date(Date.now() + 86400000) };
  await change('teacher', 'assignments', assignment);
  await change('admin', 'assignments', { ...assignment, status: 'active' });

  const submission = { id: submissionId, assignmentId, answer: 'My essay', grade: 20, status: 'graded' };
  assert.ok((await change('student', 'submissions', submission)).ok);
  assert.equal((await sync('student')).submissions[0].status, 'submitted', 'students cannot grade themselves');
  assert.equal((await change('student', 'submissions', { ...submission, id: newId() })).status, 409);

  assert.equal((await sync('other')).submissions.length, 0);
  assert.equal((await change('other', 'submissions', submission)).status, 403);
  assert.equal((await change('teacher', 'submissions', { ...submission, grade: 21 })).status, 400);
  assert.ok((await change('teacher', 'submissions', { ...submission, grade: 15, comments: 'Good' })).ok);
  const [graded] = (await sync('student')).submissions;
  assert.deepEqual([graded.grade, graded.totalPoints, graded.comments], [15, 20, 'Good']);
});

test('a session is requested, confirmed and cancelled', async () => {
  const meeting = {
    id: newId(), teacherId: people.teacher.user.id, title: 'Help', subject: 'Mathematics', type: 'individual',
    datetime: new Date(Date.now() + 86400000), status: 'scheduled', meetLink: 'https://evil.example'
  };
  assert.ok((await change('student', 'scheduledMeetings', meeting)).ok);
  const [request] = (await sync('teacher')).scheduledMeetings;
  assert.deepEqual([request.status, request.meetLink], ['requested', '']);

  assert.equal((await change('teacher', 'scheduledMeetings', { ...request, status: 'scheduled', meetLink: 'javascript:alert(1)' })).status, 400);
  await change('teacher', 'scheduledMeetings', { ...request, status: 'scheduled', meetLink: 'https://meet.example/abc' });
  assert.equal((await sync('student')).bookings[0].meetLink, 'https://meet.example/abc');
  assert.equal((await sync('friend')).bookings.length, 0);

  await change('teacher', 'scheduledMeetings', { ...request, status: 'cancelled' });
  assert.equal((await sync('student')).bookings.length, 0);
});

test('messages are private to the two people in them', async () => {
  const id = newId();
  assert.ok((await change('student', 'messages', { id, to: people.teacher.user.id, from: people.friend.user.id, text: 'Hello' })).ok);
  const [message] = (await sync('teacher')).messages;
  assert.equal(message.from, people.student.user.id, 'the sender cannot be faked');
  assert.equal((await sync('other')).messages.length, 0);
  assert.equal((await change('student', 'messages', { id: newId(), to: people.friend.user.id, text: 'Hi' })).status, 404);

  await change('student', 'messages', { id, read: true });
  assert.equal((await sync('teacher')).messages[0].read, false);
  await change('teacher', 'messages', { id, read: true });
  assert.equal((await sync('student')).messages[0].read, true);
});

test('files are uploaded, approved and opened', async () => {
  const file = { title: 'Notes', subject: 'Biology', type: 'pdf', fileName: 'notes.pdf', fileData: `data:application/pdf;base64,${Buffer.from('%PDF-1.4').toString('base64')}` };
  assert.equal((await call('/resources', { as: 'student', method: 'POST', body: file })).status, 403);
  assert.equal((await call('/resources', { as: 'teacher', method: 'POST', body: { ...file, fileName: 'page.html' } })).status, 400);
  const { status, body } = await call('/resources', { as: 'teacher', method: 'POST', body: file });
  assert.equal(status, 201);
  assert.equal((await call(`/resources/${body.id}/file`, { as: 'student' })).status, 404);
  await change('admin', 'resources', { ...body, status: 'approved' });
  assert.equal((await call(`/resources/${body.id}/file`, { as: 'student' })).body, '%PDF-1.4');
  assert.ok((await change('student', 'resourceAccess', { id: newId(), resourceId: body.id, timeSpent: 7 })).ok);
  assert.equal((await sync('admin')).resourceAccess[0].timeSpent, 7);
});

test('an administrator adds, deactivates and restores accounts', async () => {
  const user = { name: 'New', email: 'new@test.org', role: 'student', grade: '9' };
  assert.equal((await call('/users', { as: 'teacher', method: 'POST', body: user })).status, 403);
  const { body } = await call('/users', { as: 'admin', method: 'POST', body: user });
  assert.equal((await login('new@test.org', body.temporaryPassword)).status, 200);

  await change('admin', 'users', { ...body.user, status: 'inactive' });
  assert.equal((await login('new@test.org', body.temporaryPassword)).status, 403);
  await change('admin', 'users', { ...body.user, status: 'active' });
  assert.equal((await login('new@test.org', body.temporaryPassword)).status, 200);
  assert.equal((await change('admin', 'users', { ...people.admin.user, role: 'student' })).status, 400);
  assert.ok(!JSON.stringify(await sync('admin')).includes('"password"'));
});

test('a password can be changed, but only with the current one', async () => {
  const put = body => call('/auth/password', { as: 'friend', method: 'PUT', body });
  assert.equal((await put({ currentPassword: 'wrong', newPassword: 'secret2' })).status, 400);
  assert.equal((await put({ currentPassword: 'secret1', newPassword: 'secret2' })).status, 200);
  assert.equal((await login('friend@test.org', 'secret2')).status, 200);
});

test('sign-in locks after repeated wrong passwords', async () => {
  for (let i = 0; i < 5; i++) assert.equal((await login('other@test.org', 'nope')).status, 400);
  assert.equal((await login('other@test.org', 'secret1')).status, 429);
});

test('bad requests get a clear answer, not a crash', async () => {
  assert.equal((await change('student', 'nonsense', {})).status, 400);
  assert.equal((await change('student', 'messages', { id: { $gt: '' }, to: 'x', text: 'x' })).status, 400);
  assert.equal((await login({ $gt: '' }, { $gt: '' })).status, 400);
  assert.equal((await call('/nowhere', { as: 'student' })).status, 404);
  assert.equal((await call('/health')).status, 200);
});
