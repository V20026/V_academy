'use strict';

const express = require('express');
const cors = require('cors');
const initSqlJs = require('sql.js');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));
// Configure allowed origins in the Render environment variable CORS_ORIGINS (comma-separated).
const allowedOrigins = (process.env.CORS_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
app.use(cors({ origin(origin, cb) {
  if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) return cb(null, true);
  return cb(new Error('Origin not allowed by CORS'));
}}));

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DB_PATH = path.join(DATA_DIR, 'academy.sqlite');
const CONTENT_DIR = path.join(__dirname, 'ctgry');
const ADMIN_USERNAME = process.env.ADMIN_USERNAME || 'admin';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const adminSessions = new Set();
let db;

function ensureDirs() { fs.mkdirSync(DATA_DIR, { recursive: true }); fs.mkdirSync(CONTENT_DIR, { recursive: true }); }
function saveDb() {
  const bytes = db.export();
  fs.writeFileSync(DB_PATH, Buffer.from(bytes));
}
function dbGet(sql, params = []) {
  const stmt = db.prepare(sql);
  try { stmt.bind(params); return stmt.step() ? stmt.getAsObject() : null; }
  finally { stmt.free(); }
}
function dbAll(sql, params = []) {
  const stmt = db.prepare(sql); const out = [];
  try { stmt.bind(params); while (stmt.step()) out.push(stmt.getAsObject()); return out; }
  finally { stmt.free(); }
}
function dbRun(sql, params = []) { db.run(sql, params); saveDb(); }
function token() { return crypto.randomBytes(32).toString('hex'); }
function validStudent(hash) { return !!hash && !!dbGet('SELECT id FROM users WHERE user_hash = ?', [hash]); }
function validAdmin(hash) { return !!hash && adminSessions.has(hash); }
function safeName(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 80 && /^[\p{L}\p{N} _.-]+$/u.test(value) && value !== '.' && value !== '..';
}
function categoryPath(name) { if (!safeName(name)) return null; return path.join(CONTENT_DIR, name); }
function lessonFile(category, lesson) {
  if (!safeName(category) || !safeName(lesson) || !lesson.endsWith('.json')) return null;
  return path.join(CONTENT_DIR, category, lesson);
}
function requireStudent(req, res) {
  const hash = req.body.user_hash;
  if (!validStudent(hash)) { res.status(401).json({ error: 'Student login required' }); return false; }
  return true;
}
function requireAdmin(req, res) {
  if (!validAdmin(req.body.user_hash)) { res.status(401).json({ error: 'Admin login required' }); return false; }
  return true;
}
function foldersIn(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).filter(x => x.isDirectory()).map(x => x.name);
}
function lessonsIn(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).filter(x => x.isFile() && x.name.endsWith('.json')).map(x => x.name);
}
function initDb(SQL) {
  if (fs.existsSync(DB_PATH)) db = new SQL.Database(fs.readFileSync(DB_PATH)); else db = new SQL.Database();
  db.run(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, phone TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL, user_hash TEXT NOT NULL UNIQUE, learned_lessons TEXT NOT NULL DEFAULT '[]'
  )`);
  saveDb();
}

app.get('/', (req, res) => res.json({ service: 'V Academy API', status: 'ok', message: 'API is running', endpoint: '/action' }));
app.get('/health', (req, res) => res.json({ status: 'ok' }));

app.post('/action', async (req, res) => {
  const { action } = req.body || {};
  try {
    if (action === 'new_user') {
      const { name, phone, password } = req.body;
      if (![name, phone, password].every(v => typeof v === 'string' && v.trim()) || name.length > 100 || phone.length > 40 || password.length < 8 || password.length > 200)
        return res.status(400).json({ error: 'Enter valid name, phone and password (8+ characters).' });
      if (dbGet('SELECT id FROM users WHERE phone = ?', [phone.trim()])) return res.status(409).json({ error: 'Phone already registered' });
      const passwordHash = await bcrypt.hash(password, 12); const userHash = token();
      dbRun('INSERT INTO users (name, phone, password_hash, user_hash) VALUES (?, ?, ?, ?)', [name.trim(), phone.trim(), passwordHash, userHash]);
      return res.status(201).json({ status: 'success', user_hash: userHash });
    }
    if (action === 'login') {
      const { phone, password } = req.body;
      if (typeof phone !== 'string' || typeof password !== 'string') return res.status(400).json({ error: 'Phone and password required' });
      const user = dbGet('SELECT * FROM users WHERE phone = ?', [phone.trim()]);
      if (!user || !(await bcrypt.compare(password, user.password_hash))) return res.status(401).json({ error: 'Invalid phone or password' });
      return res.json({ status: 'success', user_hash: user.user_hash });
    }
    if (action === 'admin_login') {
      const { username, password } = req.body;
      if (!ADMIN_PASSWORD) return res.status(503).json({ error: 'Admin credentials are not configured on the server' });
      if (username !== ADMIN_USERNAME || typeof password !== 'string' || !crypto.timingSafeEqual(Buffer.from(password.padEnd(256).slice(0,256)), Buffer.from(ADMIN_PASSWORD.padEnd(256).slice(0,256))))
        return res.status(401).json({ error: 'Invalid username or password' });
      const adminHash = token(); adminSessions.add(adminHash);
      return res.json({ status: 'success', role: 'admin', user_hash: adminHash });
    }
    if (action === 'admin_logout') { adminSessions.delete(req.body.user_hash); return res.json({ status: 'success' }); }

    if (['get_category', 'get_lessons', 'lsnlst', 'gttpic', 'mark_learned'].includes(action)) {
      if (!requireStudent(req, res)) return;
    } else if (['admin_get_category','admin_get_lessons','admin_lsnlst','admin_create_category','admin_create_lesson_folder','add_lesson'].includes(action)) {
      if (!requireAdmin(req, res)) return;
    } else if (!action) return res.status(400).json({ error: 'action required' });

    if (action === 'get_category' || action === 'admin_get_category') {
      return res.json({ status: 'success', categories: foldersIn(CONTENT_DIR) });
    }
    if (action === 'get_lessons' || action === 'admin_get_lessons') {
      const { category_name } = req.body; const dir = categoryPath(category_name);
      if (!dir) return res.status(400).json({ error: 'Invalid category name' });
      if (!fs.existsSync(dir)) return res.status(404).json({ error: 'Category not found' });
      return res.json({ status: 'success', category: category_name, lessons: lessonsIn(dir) });
    }
    if (action === 'lsnlst' || action === 'admin_lsnlst') {
      const { category_name } = req.body; const dir = categoryPath(category_name);
      if (!dir) return res.status(400).json({ error: 'Invalid category name' });
      if (!fs.existsSync(dir)) return res.status(404).json({ error: 'Category not found' });
      return res.json({ status: 'success', folders: foldersIn(dir) });
    }
    if (action === 'gttpic') {
      const { category_name, lesson_name } = req.body;
      if (!safeName(category_name) || !safeName(lesson_name)) return res.status(400).json({ error: 'Invalid category or folder' });
      const folder = path.join(CONTENT_DIR, category_name, lesson_name);
      const file = path.join(folder, 'lesson.json');
      if (!fs.existsSync(file)) return res.status(404).json({ error: 'Lesson not found in selected folder' });
      return res.json({ status: 'success', data: JSON.parse(fs.readFileSync(file, 'utf8')) });
    }
    if (action === 'mark_learned') {
      const { user_hash, lesson_id } = req.body;
      if (typeof lesson_id !== 'string' || lesson_id.length > 300) return res.status(400).json({ error: 'Invalid lesson id' });
      const user = dbGet('SELECT learned_lessons FROM users WHERE user_hash = ?', [user_hash]);
      let learned = []; try { learned = JSON.parse(user.learned_lessons || '[]'); } catch { learned = []; }
      if (!learned.includes(lesson_id)) learned.push(lesson_id);
      dbRun('UPDATE users SET learned_lessons = ? WHERE user_hash = ?', [JSON.stringify(learned), user_hash]);
      return res.json({ status: 'success', learned_lessons: learned });
    }
    if (action === 'admin_create_category') {
      const { category_name } = req.body; const dir = categoryPath(category_name);
      if (!dir) return res.status(400).json({ error: 'Invalid category name' });
      if (fs.existsSync(dir)) return res.status(409).json({ error: 'Category already exists' });
      fs.mkdirSync(dir, { recursive: false }); return res.status(201).json({ status: 'success' });
    }
    if (action === 'admin_create_lesson_folder') {
      const { category_name, lesson_name } = req.body; const dir = categoryPath(category_name);
      if (!dir || !safeName(lesson_name)) return res.status(400).json({ error: 'Invalid category or folder name' });
      if (!fs.existsSync(dir)) return res.status(404).json({ error: 'Category not found' });
      const folder = path.join(dir, lesson_name); if (fs.existsSync(folder)) return res.status(409).json({ error: 'Folder already exists' });
      fs.mkdirSync(folder); return res.status(201).json({ status: 'success' });
    }
    if (action === 'add_lesson') {
      const { category_name, lesson_name, title, text: lessonText } = req.body;
      const dir = categoryPath(category_name);
      if (!dir || !safeName(lesson_name) || typeof title !== 'string' || typeof lessonText !== 'string' || lessonText.length > 500000) return res.status(400).json({ error: 'Invalid lesson data' });
      if (!fs.existsSync(dir)) return res.status(404).json({ error: 'Category not found' });
      const folder = path.join(dir, lesson_name);
      if (!fs.existsSync(folder) || !fs.statSync(folder).isDirectory()) return res.status(404).json({ error: 'Lesson folder not found' });
      const file = path.join(folder, 'lesson.json');
      fs.writeFileSync(file, JSON.stringify({ title, category: category_name, folder: lesson_name, text: lessonText, created_at: new Date().toISOString() }, null, 2), 'utf8');
      return res.status(201).json({ status: 'success' });
    }
    return res.status(400).json({ error: 'Unknown action' });
  } catch (err) {
    console.error('Request error:', err.message);
    return res.status(500).json({ error: 'Server error' });
  }
});

app.use((err, req, res, next) => { console.error(err.message); res.status(400).json({ error: 'Bad request' }); });

(async () => {
  ensureDirs();
  const SQL = await initSqlJs(); initDb(SQL);
  app.listen(PORT, '0.0.0.0', () => console.log(`V Academy API listening on ${PORT}`));
})();
