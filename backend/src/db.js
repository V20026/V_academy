'use strict';
const fs = require('node:fs');
const path = require('node:path');
const initSqlJs = require('sql.js');
let db, dbPath;
function query(sql, params=[]) { const st=db.prepare(sql); try { st.bind(params); return st.step() ? st.getAsObject() : null; } finally { st.free(); } }
function all(sql, params=[]) { const st=db.prepare(sql); try { st.bind(params); const rows=[]; while(st.step()) rows.push(st.getAsObject()); return rows; } finally { st.free(); } }
function persist() { const bytes=Buffer.from(db.export()); const tmp=dbPath+'.tmp'; fs.writeFileSync(tmp,bytes,{mode:0o600}); fs.renameSync(tmp,dbPath); }
function run(sql,params=[]) { db.run(sql,params); persist(); }
function batch(fn) { db.run('BEGIN'); try { fn(); db.run('COMMIT'); persist(); } catch(e) { db.run('ROLLBACK'); throw e; } }
async function init(dir) {
  const SQL=await initSqlJs(); fs.mkdirSync(dir,{recursive:true,mode:0o700}); dbPath=path.join(dir,'vacademy.sqlite');
  db=fs.existsSync(dbPath)?new SQL.Database(fs.readFileSync(dbPath)):new SQL.Database(); db.run('PRAGMA foreign_keys = ON;');
  db.run(`
  CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL,phone TEXT UNIQUE NOT NULL,password_hash TEXT NOT NULL,role TEXT NOT NULL DEFAULT 'student',created_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS sessions(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER NOT NULL,token_hash TEXT UNIQUE NOT NULL,expires_at TEXT NOT NULL,created_at TEXT NOT NULL,FOREIGN KEY(user_id) REFERENCES users(id));
  CREATE TABLE IF NOT EXISTS categories(id INTEGER PRIMARY KEY AUTOINCREMENT,slug TEXT UNIQUE NOT NULL,title TEXT NOT NULL,created_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS lessons(id INTEGER PRIMARY KEY AUTOINCREMENT,slug TEXT UNIQUE NOT NULL,category_slug TEXT NOT NULL,title TEXT NOT NULL,content_md TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'draft',updated_at TEXT NOT NULL,created_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS progress(user_id INTEGER NOT NULL,lesson_slug TEXT NOT NULL,completed INTEGER NOT NULL DEFAULT 0,attempts INTEGER NOT NULL DEFAULT 0,updated_at TEXT NOT NULL,PRIMARY KEY(user_id,lesson_slug),FOREIGN KEY(user_id) REFERENCES users(id));
  CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at); CREATE INDEX IF NOT EXISTS idx_lessons_status ON lessons(status); CREATE INDEX IF NOT EXISTS idx_progress_user ON progress(user_id);
  CREATE TABLE IF NOT EXISTS course_documents(course_id TEXT PRIMARY KEY,title TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'draft',content_json TEXT NOT NULL,version INTEGER NOT NULL DEFAULT 1,updated_at TEXT NOT NULL,updated_by INTEGER);
  CREATE TABLE IF NOT EXISTS placement_results(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER NOT NULL,quiz_version TEXT NOT NULL,score INTEGER NOT NULL,total INTEGER NOT NULL,level TEXT NOT NULL,answers_json TEXT NOT NULL,weak_concepts_json TEXT NOT NULL,completed_at TEXT NOT NULL,FOREIGN KEY(user_id) REFERENCES users(id));
  CREATE INDEX IF NOT EXISTS idx_placement_user ON placement_results(user_id,completed_at);
  CREATE TABLE IF NOT EXISTS stage_progress(user_id INTEGER NOT NULL,lesson_id TEXT NOT NULL,stage_id TEXT NOT NULL,completed INTEGER NOT NULL DEFAULT 0,updated_at TEXT NOT NULL,PRIMARY KEY(user_id,lesson_id,stage_id),FOREIGN KEY(user_id) REFERENCES users(id));
  CREATE TABLE IF NOT EXISTS concept_mastery(user_id INTEGER NOT NULL,concept_id TEXT NOT NULL,score INTEGER NOT NULL,attempts INTEGER NOT NULL DEFAULT 0,correct INTEGER NOT NULL DEFAULT 0,updated_at TEXT NOT NULL,PRIMARY KEY(user_id,concept_id),FOREIGN KEY(user_id) REFERENCES users(id));
  CREATE TABLE IF NOT EXISTS final_assessments(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER NOT NULL,score INTEGER NOT NULL,total INTEGER NOT NULL,percent INTEGER NOT NULL,project_type TEXT,submitted_at TEXT NOT NULL,FOREIGN KEY(user_id) REFERENCES users(id));
  CREATE INDEX IF NOT EXISTS idx_final_user ON final_assessments(user_id,submitted_at);
  CREATE TABLE IF NOT EXISTS admin_audit(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER NOT NULL,action TEXT NOT NULL,target TEXT NOT NULL,created_at TEXT NOT NULL,FOREIGN KEY(user_id) REFERENCES users(id));
  `);
  // Add publication snapshots without discarding an existing published course.
  const courseColumns = db.exec('PRAGMA table_info(course_documents)')[0]?.values?.map(row => row[1]) || [];
  if (!courseColumns.includes('published_content_json')) db.run('ALTER TABLE course_documents ADD COLUMN published_content_json TEXT');
  if (!courseColumns.includes('published_version')) db.run('ALTER TABLE course_documents ADD COLUMN published_version INTEGER');
  db.run('UPDATE course_documents SET published_content_json=content_json,published_version=version WHERE status="published" AND published_content_json IS NULL');
  persist(); return {query,all,run,batch,persist};
}
module.exports={init};
