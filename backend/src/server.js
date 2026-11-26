'use strict';
const express = require('express');
const bcrypt = require('bcryptjs');
const fs = require('node:fs');
const path = require('node:path');
const security = require('./security');
const { init } = require('./db');
const learning = require('./learning');
const { validateCourse } = require('./course-validation');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const NODE_ENV = process.env.NODE_ENV || 'development';
const allowedOrigins = (process.env.CORS_ORIGINS || '').split(',').map(x => x.trim()).filter(Boolean);
const allowRegistration = process.env.ALLOW_REGISTRATION === 'true';
const sessionHours = Math.min(168, Math.max(1, Number(process.env.SESSION_TTL_HOURS || 12)));
const dataDir = path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data'));
const courseFile = path.resolve(__dirname, '..', '..', 'content', 'ai-foundations', 'course.json');
let store;

app.disable('x-powered-by');
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Cache-Control': 'no-store'
  });
  if (NODE_ENV === 'production') res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  next();
});
app.use((req, res, next) => {
  const origin = req.get('origin');
  if (!origin) return next();
  if (!allowedOrigins.includes(origin)) return res.status(403).json({ error: 'Origin not allowed' });
  res.set('Access-Control-Allow-Origin', origin);
  res.set('Vary', 'Origin');
  res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.set('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  return next();
});
app.use(express.json({ limit: '2mb', strict: true }));

const limitBuckets = new Map();
function limiter({ windowMs = 60000, max = 60 } = {}) {
  return (req, res, next) => {
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    let bucket = limitBuckets.get(key);
    if (!bucket || now - bucket.start > windowMs) bucket = { start: now, count: 0 };
    bucket.count += 1;
    limitBuckets.set(key, bucket);
    if (bucket.count > max) return res.status(429).json({ error: 'Too many requests. Please wait and try again.' });
    next();
  };
}
app.use(limiter({ max: 150 }));
const authLimiter = limiter({ windowMs: 60000, max: 8 });
const ID_PATTERN = /^[a-z0-9][a-z0-9._-]{1,79}$/;
const LEVELS = new Set(['A', 'B', 'C']);
const PROJECTS = new Set(['classifier', 'assistant']);
const nowIso = () => new Date().toISOString();
function validInteger(v, min, max) { return Number.isInteger(v) && v >= min && v <= max; }
function audit(userId, action, target) {
  store.run('INSERT INTO admin_audit(user_id,action,target,created_at) VALUES(?,?,?,?)', [userId, action, target, nowIso()]);
}
function auth(requiredRole) {
  return (req, res, next) => {
    const raw = (req.get('authorization') || '').replace(/^Bearer\s+/i, '');
    if (!security.validToken(raw)) return res.status(401).json({ error: 'Authentication required' });
    const session = store.query('SELECT s.user_id,s.expires_at,u.role,u.name FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=?', [security.tokenHash(raw)]);
    if (!session || new Date(session.expires_at) <= new Date()) return res.status(401).json({ error: 'Session expired or invalid' });
    req.user = session;
    req.rawToken = raw;
    if (!security.roleAllowed(requiredRole, session.role)) return res.status(403).json({ error: 'Insufficient permissions' });
    next();
  };
}
function createSession(userId) {
  const token = security.token();
  const expires = new Date(Date.now() + sessionHours * 3600000).toISOString();
  store.run('INSERT INTO sessions(user_id,token_hash,expires_at,created_at) VALUES(?,?,?,?)', [userId, security.tokenHash(token), expires, nowIso()]);
  return { token, expires_at: expires };
}
function parseCourseRow(row) {
  if (!row) return null;
  try { return { ...row, content: JSON.parse(row.content_json) }; } catch { return null; }
}

app.get('/health', (req, res) => res.json({ status: 'ok', service: 'V ACADEMY API', version: '3.0.0' }));

// Published, structured course content is public. The answer keys are formative client-side checks,
// not a high-stakes examination or a secure certification system.
app.get('/api/courses/ai-foundations', (req, res) => {
  const row = parseCourseRow(store.query('SELECT course_id,title,status,published_content_json AS content_json,published_version AS version,updated_at FROM course_documents WHERE course_id=? AND published_content_json IS NOT NULL', ['ai-foundations']));
  if (!row) return res.status(404).json({ error: 'Published course not found' });
  res.json({ course: row.content, version: row.version, updated_at: row.updated_at });
});

app.post('/api/auth/register', authLimiter, (req, res) => {
  if (!allowRegistration) return res.status(403).json({ error: 'Registration is currently closed' });
  const { name, phone, password } = req.body || {};
  const normalizedPhone = security.normalizePhone(phone);
  if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80 || !security.validPhone(normalizedPhone) || !security.validPassword(password)) {
    return res.status(400).json({ error: 'Please provide a valid name, phone and password (10-128 characters).' });
  }
  if (store.query('SELECT id FROM users WHERE phone=?', [normalizedPhone])) return res.status(409).json({ error: 'An account with this phone already exists' });
  try {
    const hash = bcrypt.hashSync(password, 12);
    store.run('INSERT INTO users(name,phone,password_hash,role,created_at) VALUES(?,?,?,?,?)', [name.trim(), normalizedPhone, hash, 'student', nowIso()]);
    const user = store.query('SELECT id,name,role FROM users WHERE phone=?', [normalizedPhone]);
    return res.status(201).json({ user: { name: user.name, role: user.role }, ...createSession(user.id) });
  } catch { return res.status(500).json({ error: 'Registration failed' }); }
});
app.post('/api/auth/login', authLimiter, (req, res) => {
  const { phone, password, username } = req.body || {};
  const normalizedPhone = security.normalizePhone(phone || '');
  let user = normalizedPhone ? store.query('SELECT * FROM users WHERE phone=?', [normalizedPhone]) : null;
  if (!user && typeof username === 'string' && username.trim()) {
    const identifier = username.trim();
    user = store.query('SELECT * FROM users WHERE name=? AND role="admin"', [identifier]);
    if (!user) {
      const candidatePhone = security.normalizePhone(identifier);
      if (security.validPhone(candidatePhone)) user = store.query('SELECT * FROM users WHERE phone=? AND role="instructor"', [candidatePhone]);
    }
  }
  if (!user || typeof password !== 'string' || !bcrypt.compareSync(password, user.password_hash)) return res.status(401).json({ error: 'Invalid credentials' });
  return res.json({ user: { name: user.name, role: user.role }, ...createSession(user.id) });
});
app.post('/api/auth/logout', auth(), (req, res) => {
  store.run('DELETE FROM sessions WHERE token_hash=?', [security.tokenHash(req.rawToken)]);
  res.json({ status: 'success' });
});

// Legacy lesson API is retained for backward compatibility with the previous workspace.
app.get('/api/categories', auth('student'), (req, res) => res.json({ categories: store.all('SELECT slug,title FROM categories ORDER BY title') }));
app.get('/api/lessons', auth('student'), (req, res) => res.json({ lessons: store.all('SELECT slug,category_slug,title,updated_at FROM lessons WHERE status="published" ORDER BY category_slug,title') }));
app.get('/api/lessons/:slug', auth('student'), (req, res) => {
  if (!security.validSlug(req.params.slug)) return res.status(400).json({ error: 'Invalid lesson slug' });
  const lesson = store.query('SELECT slug,category_slug,title,content_md,updated_at FROM lessons WHERE slug=? AND status="published"', [req.params.slug]);
  if (!lesson) return res.status(404).json({ error: 'Lesson not found' });
  res.json({ lesson });
});
app.get('/api/progress', auth('student'), (req, res) => res.json({ progress: store.all('SELECT lesson_slug,completed,attempts,updated_at FROM progress WHERE user_id=?', [req.user.user_id]) }));
app.get('/api/learning/recommendation', auth('student'), (req, res) => {
  const progress = store.all('SELECT lesson_slug,completed,attempts FROM progress WHERE user_id=?', [req.user.user_id]);
  const lessons = store.all('SELECT slug,title FROM lessons WHERE status="published" ORDER BY category_slug,title');
  res.json({ recommendation: learning.recommend(progress, lessons) });
});
app.put('/api/progress/:slug', auth('student'), (req, res) => {
  const { completed, attempts } = req.body || {};
  if (!security.validSlug(req.params.slug) || !store.query('SELECT id FROM lessons WHERE slug=? AND status="published"', [req.params.slug])) return res.status(404).json({ error: 'Published lesson not found' });
  if (typeof completed !== 'boolean' || !validInteger(attempts, 0, 10000)) return res.status(400).json({ error: 'Invalid progress values' });
  const now = nowIso();
  store.run('INSERT INTO progress(user_id,lesson_slug,completed,attempts,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(user_id,lesson_slug) DO UPDATE SET completed=excluded.completed,attempts=excluded.attempts,updated_at=excluded.updated_at', [req.user.user_id, req.params.slug, completed ? 1 : 0, attempts, now]);
  res.json({ status: 'success', updated_at: now });
});

// Placement results: only derived answers, concept ids and the non-sensitive level are stored.
app.post('/api/placement/results', auth('student'), (req, res) => {
  const { version, score, total, level, answers, weakConcepts } = req.body || {};
  if (typeof version !== 'string' || version.length > 30 || total !== 8 || !validInteger(score, 0, 8) || !LEVELS.has(level) || !Array.isArray(answers) || answers.length !== 8 || !Array.isArray(weakConcepts) || weakConcepts.length > 8 || weakConcepts.some(x => typeof x !== 'string' || !ID_PATTERN.test(x))) {
    return res.status(400).json({ error: 'Invalid placement result payload' });
  }
  const expectedLevel = score <= 3 ? 'A' : score <= 6 ? 'B' : 'C';
  if (level !== expectedLevel) return res.status(400).json({ error: 'Placement level does not match score' });
  for (const a of answers) if (!a || typeof a.questionId !== 'string' || typeof a.concept !== 'string' || typeof a.correct !== 'boolean') return res.status(400).json({ error: 'Invalid placement answer record' });
  const at = nowIso();
  store.run('INSERT INTO placement_results(user_id,quiz_version,score,total,level,answers_json,weak_concepts_json,completed_at) VALUES(?,?,?,?,?,?,?,?)', [req.user.user_id, version, score, total, level, JSON.stringify(answers), JSON.stringify([...new Set(weakConcepts)]), at]);
  res.status(201).json({ status: 'saved', score, level, completed_at: at });
});
app.get('/api/placement/results/latest', auth('student'), (req, res) => {
  const row = store.query('SELECT quiz_version,score,total,level,answers_json,weak_concepts_json,completed_at FROM placement_results WHERE user_id=? ORDER BY completed_at DESC LIMIT 1', [req.user.user_id]);
  if (!row) return res.json({ result: null });
  res.json({ result: { version: row.quiz_version, score: row.score, total: row.total, level: row.level, answers: JSON.parse(row.answers_json), weakConcepts: JSON.parse(row.weak_concepts_json), completedAt: row.completed_at } });
});

// Stage completion and transparent mastery scores.
app.get('/api/learning/recommendations', auth('student'), (req, res) => {
  const mastery = store.all('SELECT concept_id,score,attempts,correct,updated_at FROM concept_mastery WHERE user_id=?', [req.user.user_id]);
  const stages = store.all('SELECT lesson_id,stage_id,completed,updated_at FROM stage_progress WHERE user_id=?', [req.user.user_id]);
  const placement = store.query('SELECT level,score,total FROM placement_results WHERE user_id=? ORDER BY completed_at DESC LIMIT 1', [req.user.user_id]);
  let document = store.query('SELECT content_json FROM course_documents WHERE course_id=? AND status="published"', ['ai-foundations']);
  let lessons = [];
  try { lessons = document ? JSON.parse(document.content_json).lessons : []; } catch { lessons = []; }
  const recommendation = learning.recommendAdaptive({ mastery, stages, placement, lessons });
  res.json({ recommendation });
});

app.get('/api/learning/stages', auth('student'), (req, res) => {
  const rows = store.all('SELECT lesson_id,stage_id,completed,updated_at FROM stage_progress WHERE user_id=? ORDER BY lesson_id,stage_id', [req.user.user_id]);
  res.json({ stages: rows });
});
app.put('/api/learning/stages/:lessonId/:stageId', auth('student'), (req, res) => {
  const { lessonId, stageId } = req.params;
  if (!ID_PATTERN.test(lessonId) || !ID_PATTERN.test(stageId) || req.body?.completed !== true) return res.status(400).json({ error: 'Invalid stage progress payload' });
  const at = nowIso();
  store.run('INSERT INTO stage_progress(user_id,lesson_id,stage_id,completed,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(user_id,lesson_id,stage_id) DO UPDATE SET completed=excluded.completed,updated_at=excluded.updated_at', [req.user.user_id, lessonId, stageId, 1, at]);
  res.json({ status: 'saved', updated_at: at });
});
app.get('/api/learning/mastery', auth('student'), (req, res) => res.json({ mastery: store.all('SELECT concept_id,score,attempts,correct,updated_at FROM concept_mastery WHERE user_id=? ORDER BY concept_id', [req.user.user_id]) }));
app.put('/api/learning/mastery/:conceptId', auth('student'), (req, res) => {
  const conceptId = req.params.conceptId;
  const { score, attempts = 0, correct = 0 } = req.body || {};
  if (!ID_PATTERN.test(conceptId) || !validInteger(score, 0, 100) || !validInteger(attempts, 0, 100000) || !validInteger(correct, 0, attempts)) return res.status(400).json({ error: 'Invalid mastery payload' });
  const at = nowIso();
  store.run('INSERT INTO concept_mastery(user_id,concept_id,score,attempts,correct,updated_at) VALUES(?,?,?,?,?,?) ON CONFLICT(user_id,concept_id) DO UPDATE SET score=excluded.score,attempts=excluded.attempts,correct=excluded.correct,updated_at=excluded.updated_at', [req.user.user_id, conceptId, score, attempts, correct, at]);
  res.json({ status: 'saved', updated_at: at });
});
app.get('/api/assessments/final/latest', auth('student'), (req, res) => {
  const row = store.query('SELECT score,total,percent,project_type,submitted_at FROM final_assessments WHERE user_id=? ORDER BY submitted_at DESC LIMIT 1', [req.user.user_id]);
  if (!row) return res.json({ result: null });
  res.json({ result: { score: row.score, total: row.total, percent: row.percent, project: row.project_type ? { type: row.project_type } : null, completedAt: row.submitted_at } });
});

app.post('/api/assessments/final', auth('student'), (req, res) => {
  const { score, total, percent, project } = req.body || {};
  if (total !== 10 || !validInteger(score, 0, 10) || !validInteger(percent, 0, 100) || percent !== Math.round(score / total * 100) || (project !== null && project !== undefined && !PROJECTS.has(project))) return res.status(400).json({ error: 'Invalid final assessment payload' });
  const at = nowIso();
  store.run('INSERT INTO final_assessments(user_id,score,total,percent,project_type,submitted_at) VALUES(?,?,?,?,?,?)', [req.user.user_id, score, total, percent, project || null, at]);
  res.status(201).json({ status: 'saved', score, total, percent, submitted_at: at });
});

// Admin content studio. Updates are saved as drafts and require an explicit publish action.
app.get('/api/admin/courses/ai-foundations', auth(['admin','instructor']), (req, res) => {
  const row = parseCourseRow(store.query('SELECT course_id,title,status,content_json,version,published_version,updated_at FROM course_documents WHERE course_id=?', ['ai-foundations']));
  if (!row) return res.status(404).json({ error: 'Course document not found' });
  res.json({ course: row.content, status: row.status, version: row.version, updated_at: row.updated_at });
});
app.put('/api/admin/courses/ai-foundations', auth(['admin','instructor']), (req, res) => {
  const { course } = req.body || {};
  const check = validateCourse(course);
  if (!check.valid) return res.status(400).json({ error: 'Course content validation failed', details: check.errors.slice(0, 40) });
  const current = store.query('SELECT version FROM course_documents WHERE course_id=?', ['ai-foundations']);
  const version = Number(current?.version || 0) + 1;
  const at = nowIso();
  store.run('INSERT INTO course_documents(course_id,title,status,content_json,version,updated_at,updated_by,published_content_json,published_version) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(course_id) DO UPDATE SET title=excluded.title,status=CASE WHEN course_documents.published_content_json IS NULL THEN "draft" ELSE "published" END,content_json=excluded.content_json,version=excluded.version,updated_at=excluded.updated_at,updated_by=excluded.updated_by', ['ai-foundations', course.title, 'draft', JSON.stringify(course), version, at, req.user.user_id, null, null]);
  audit(req.user.user_id, 'course.save_draft', 'ai-foundations');
  res.json({ status: 'draft_saved', version, updated_at: at });
});
app.post('/api/admin/courses/ai-foundations/publish', auth('admin'), (req, res) => {
  const row = store.query('SELECT content_json,version FROM course_documents WHERE course_id=?', ['ai-foundations']);
  if (!row) return res.status(404).json({ error: 'Course document not found' });
  let course;
  try { course = JSON.parse(row.content_json); } catch { return res.status(409).json({ error: 'Stored course JSON is invalid' }); }
  const check = validateCourse(course);
  if (!check.valid) return res.status(400).json({ error: 'Course content validation failed', details: check.errors.slice(0, 40) });
  const at = nowIso();
  store.run('UPDATE course_documents SET status="published",published_content_json=content_json,published_version=version,updated_at=?,updated_by=? WHERE course_id=?', [at, req.user.user_id, 'ai-foundations']);
  audit(req.user.user_id, 'course.publish', 'ai-foundations');
  res.json({ status: 'published', version: row.version, updated_at: at });
});
app.post('/api/admin/courses/ai-foundations/unpublish', auth('admin'), (req, res) => {
  const row = store.query('SELECT version FROM course_documents WHERE course_id=?', ['ai-foundations']);
  if (!row) return res.status(404).json({ error: 'Course document not found' });
  const at = nowIso();
  store.run('UPDATE course_documents SET status="draft",published_content_json=NULL,published_version=NULL,updated_at=?,updated_by=? WHERE course_id=?', [at, req.user.user_id, 'ai-foundations']);
  audit(req.user.user_id, 'course.unpublish', 'ai-foundations');
  res.json({ status: 'unpublished', version: row.version, updated_at: at });
});
app.get('/api/admin/analytics/learning', auth('admin'), (req, res) => {
  const users = store.query('SELECT COUNT(*) AS count FROM users WHERE role="student"')?.count || 0;
  const placements = store.query('SELECT COUNT(*) AS count FROM placement_results')?.count || 0;
  const stages = store.query('SELECT COUNT(*) AS count FROM stage_progress WHERE completed=1')?.count || 0;
  const finals = store.query('SELECT COUNT(*) AS count FROM final_assessments')?.count || 0;
  res.json({ totals: { students: users, placementAttempts: placements, completedStages: stages, finalAttempts: finals }, note: 'Aggregate counts only; no student-level personal data is exposed in this endpoint.' });
});

app.post('/api/admin/instructors', auth('admin'), authLimiter, (req, res) => {
  const { name, phone, password } = req.body || {};
  const normalizedPhone = security.normalizePhone(phone);
  if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80 || !security.validPhone(normalizedPhone) || !security.validPassword(password)) {
    return res.status(400).json({ error: 'Provide a name, valid phone and password (10-128 characters).' });
  }
  if (store.query('SELECT id FROM users WHERE phone=?', [normalizedPhone])) return res.status(409).json({ error: 'A user with this phone already exists' });
  const hash = bcrypt.hashSync(password, 12);
  store.run('INSERT INTO users(name,phone,password_hash,role,created_at) VALUES(?,?,?,?,?)', [name.trim(), normalizedPhone, hash, 'instructor', nowIso()]);
  const instructor = store.query('SELECT id,name,role,created_at FROM users WHERE phone=?', [normalizedPhone]);
  audit(req.user.user_id, 'instructor.create', String(instructor.id));
  res.status(201).json({ instructor: { id: instructor.id, name: instructor.name, role: instructor.role, created_at: instructor.created_at }, message: 'Content-manager account created. It can edit drafts but cannot publish.' });
});

app.post('/api/admin/students', auth('admin'), authLimiter, (req, res) => {
  const { name, phone, password } = req.body || {};
  const normalizedPhone = security.normalizePhone(phone);
  if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80 || !security.validPhone(normalizedPhone) || !security.validPassword(password)) {
    return res.status(400).json({ error: 'Provide a name, valid phone and password (10-128 characters).' });
  }
  if (store.query('SELECT id FROM users WHERE phone=?', [normalizedPhone])) return res.status(409).json({ error: 'A user with this phone already exists' });
  const hash = bcrypt.hashSync(password, 12);
  store.run('INSERT INTO users(name,phone,password_hash,role,created_at) VALUES(?,?,?,?,?)', [name.trim(), normalizedPhone, hash, 'student', nowIso()]);
  const student = store.query('SELECT id,name,role,created_at FROM users WHERE phone=?', [normalizedPhone]);
  audit(req.user.user_id, 'student.create', String(student.id));
  res.status(201).json({ student: { id: student.id, name: student.name, role: student.role, created_at: student.created_at }, message: 'Student account created; the password is not stored in plaintext.' });
});
app.get('/api/admin/students', auth('admin'), (req, res) => {
  const students = store.all('SELECT id,name,role,created_at FROM users WHERE role="student" ORDER BY created_at DESC LIMIT 200');
  res.json({ students });
});

app.get('/api/admin/categories', auth('admin'), (req, res) => res.json({ categories: store.all('SELECT slug,title,created_at FROM categories ORDER BY title') }));
app.post('/api/admin/categories', auth('admin'), (req, res) => {
  const { slug, title } = req.body || {};
  if (!security.validSlug(slug) || !security.validName(title)) return res.status(400).json({ error: 'Invalid category' });
  if (store.query('SELECT id FROM categories WHERE slug=?', [slug])) return res.status(409).json({ error: 'Category already exists' });
  store.run('INSERT INTO categories(slug,title,created_at) VALUES(?,?,?)', [slug, title.trim(), nowIso()]);
  res.status(201).json({ status: 'success', category: { slug, title: title.trim() } });
});
app.get('/api/admin/lessons', auth('admin'), (req, res) => res.json({ lessons: store.all('SELECT id,slug,category_slug,title,status,updated_at FROM lessons ORDER BY updated_at DESC') }));
function lessonPayload(body) {
  const { slug, category_slug, title, content_md, status } = body || {};
  if (!security.validSlug(slug) || !security.validSlug(category_slug) || !security.validName(title) || !security.safeMarkdown(content_md) || !['draft', 'published'].includes(status)) return null;
  if (!store.query('SELECT slug FROM categories WHERE slug=?', [category_slug])) return null;
  return { slug, category_slug, title: title.trim(), content_md, status };
}
app.post('/api/admin/lessons', auth('admin'), (req, res) => {
  const l = lessonPayload(req.body); if (!l) return res.status(400).json({ error: 'Invalid lesson payload or category' });
  if (store.query('SELECT id FROM lessons WHERE slug=?', [l.slug])) return res.status(409).json({ error: 'Lesson slug already exists' });
  const at = nowIso(); store.run('INSERT INTO lessons(slug,category_slug,title,content_md,status,updated_at,created_at) VALUES(?,?,?,?,?,?,?)', [l.slug,l.category_slug,l.title,l.content_md,l.status,at,at]);
  res.status(201).json({ status: 'success', lesson: { slug: l.slug, status: l.status } });
});
app.put('/api/admin/lessons/:slug', auth('admin'), (req, res) => {
  const l = lessonPayload({ ...req.body, slug: req.params.slug }); if (!l) return res.status(400).json({ error: 'Invalid lesson payload or category' });
  if (!store.query('SELECT id FROM lessons WHERE slug=?', [l.slug])) return res.status(404).json({ error: 'Lesson not found' });
  store.run('UPDATE lessons SET category_slug=?,title=?,content_md=?,status=?,updated_at=? WHERE slug=?', [l.category_slug,l.title,l.content_md,l.status,nowIso(),l.slug]);
  res.json({ status: 'success' });
});
app.delete('/api/admin/lessons/:slug', auth('admin'), (req, res) => {
  if (!security.validSlug(req.params.slug)) return res.status(400).json({ error: 'Invalid slug' });
  if (!store.query('SELECT id FROM lessons WHERE slug=?', [req.params.slug])) return res.status(404).json({ error: 'Lesson not found' });
  store.run('DELETE FROM progress WHERE lesson_slug=?', [req.params.slug]); store.run('DELETE FROM lessons WHERE slug=?', [req.params.slug]);
  res.json({ status: 'success' });
});

app.use((req, res) => res.status(404).json({ error: 'Route not found' }));
app.use((err, req, res, next) => {
  if (err instanceof SyntaxError && err.status === 400) return res.status(400).json({ error: 'Malformed JSON' });
  console.error('Unhandled API error:', err.message); return res.status(500).json({ error: 'Internal server error' });
});

async function boot() {
  if (!process.env.ADMIN_USERNAME || !process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSWORD.length < 16) {
    console.error('Startup blocked: set ADMIN_USERNAME and ADMIN_PASSWORD (minimum 16 characters).'); process.exit(1); return;
  }
  store = await init(dataDir);
  const adminName = process.env.ADMIN_USERNAME.trim();
  const existingAdmin = store.query('SELECT id FROM users WHERE name=? AND role="admin"', [adminName]);
  if (!existingAdmin) {
    const hash = bcrypt.hashSync(process.env.ADMIN_PASSWORD, 12);
    store.run('INSERT INTO users(name,phone,password_hash,role,created_at) VALUES(?,?,?,?,?)', [adminName, `admin:${adminName}`, hash, 'admin', nowIso()]);
    console.log('Bootstrap admin account created.');
  } else console.log('Admin account already exists; environment password is not reset automatically.');
  const courseExists = store.query('SELECT course_id FROM course_documents WHERE course_id=?', ['ai-foundations']);
  if (!courseExists) {
    const raw = fs.readFileSync(courseFile, 'utf8'); const course = JSON.parse(raw); const check = validateCourse(course);
    if (!check.valid) throw new Error(`Bundled course validation failed: ${check.errors.join('; ')}`);
    store.run('INSERT INTO course_documents(course_id,title,status,content_json,version,updated_at,published_content_json,published_version) VALUES(?,?,?,?,?,?,?,?)', ['ai-foundations', course.title, 'published', JSON.stringify(course), 1, nowIso(), JSON.stringify(course), 1]);
  }
  if (!store.query('SELECT slug FROM categories WHERE slug=?', ['ai-foundations'])) store.run('INSERT INTO categories(slug,title,created_at) VALUES(?,?,?)', ['ai-foundations','AI Foundations',nowIso()]);
  app.listen(PORT, () => console.log(`V ACADEMY API v3 listening on ${PORT}`));
}
boot().catch(err => { console.error('API boot failed:', err.message); process.exit(1); });
