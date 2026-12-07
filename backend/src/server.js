'use strict';
const express = require('express');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const fs = require('node:fs');
const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });
const security = require('./security');
const { init } = require('./db');
const learning = require('./learning');
const { validateCourse } = require('./course-validation');
const { DEFAULT_MODEL, generateCloudflareAnswer } = require('./cloudflare-ai');
const vMail = require('./v-mail-engine');
const { quickAcademyAnswer } = require('./academy-faq');

const app = express();
// Render runs behind a trusted reverse proxy; use its forwarded client IP for rate limiting.
app.set('trust proxy', 1);
const PORT = Number(process.env.PORT || 3000);
const NODE_ENV = process.env.NODE_ENV || 'development';
const allowedOrigins = new Set(['https://v20026.github.io', ...(process.env.CORS_ORIGINS || '').split(',').map(x => x.trim().replace(/\/+$/, '')).filter(Boolean)]);
const sessionHours = Math.min(168, Math.max(1, Number(process.env.SESSION_TTL_HOURS || 12)));
const dataDir = path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data'));
const courseFile = path.resolve(__dirname, '..', '..', 'content', 'ai-foundations', 'course.json');
const curriculumRoot = path.resolve(__dirname, '..', '..', 'content', 'curriculum');
const assessmentKeyFile = path.resolve(__dirname, '..', 'private', 'assessment-keys.json');
const curriculumCatalogFile = path.join(curriculumRoot, 'catalog.json');
let store; let curriculumCatalog = null; let assessmentKeys = {};
// Ephemeral heartbeat timestamps avoid rewriting the complete sql.js database on every request.
const liveSeen = new Map();
const aiCoachRequests = new Map();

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
  if (!allowedOrigins.has(origin)) return res.status(403).json({ error: 'Origin not allowed' });
  res.set('Access-Control-Allow-Origin', origin);
  res.set('Vary', 'Origin');
  res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-VA-Device-ID');
  res.set('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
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
    if (limitBuckets.size > 10000) { for (const [ip, item] of limitBuckets) if (now - item.start > windowMs * 2) limitBuckets.delete(ip); }
    if (bucket.count > max) return res.status(429).json({ error: 'Too many requests. Please wait and try again.' });
    next();
  };
}
app.use(limiter({ max: 150 }));
const authLimiter = limiter({ windowMs: 60000, max: 8 });
const ID_PATTERN = /^[a-z0-9][a-z0-9._-]{1,79}$/;
const DUMMY_PASSWORD_HASH = bcrypt.hashSync(crypto.randomBytes(32).toString('hex'), 12);
const LEVELS = new Set(['A', 'B', 'C']);
const PROJECTS = new Set(['classifier', 'assistant']);
// The three named co-founders are equal partners: each receives the same full owner permissions.
// Accounts are promoted only after their normal email-verified registration exists.
const PARTNER_ADMIN_USERNAMES = new Set(['ahmad_fallah', 'alireza.rashidi', 'dani_v']);
const nowIso = () => new Date().toISOString();
function validInteger(v, min, max) { return Number.isInteger(v) && v >= min && v <= max; }
function audit(userId, action, target) {
  store.run('INSERT INTO admin_audit(user_id,action,target,created_at) VALUES(?,?,?,?)', [userId, action, target, nowIso()]);
}
function auth(requiredRole) {
  return (req, res, next) => {
    const raw = (req.get('authorization') || '').replace(/^Bearer\s+/i, '');
    if (!security.validToken(raw)) return res.status(401).json({ error: 'Authentication required' });
    const tokenHash = security.tokenHash(raw);
    const presentedDevice = req.get('x-va-device-id') || '';
    let session = store.query(
      'SELECT s.id AS session_id,s.user_id,s.expires_at,s.device_id,s.last_seen_at,u.role,u.name,u.username,u.first_name,u.last_name,u.is_owner,u.is_active,u.permissions_json,u.created_at,u.email,u.email_verified,u.device_id AS bound_device_id FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.revoked_at IS NULL',
      [tokenHash]
    );
    if (session && (Number(session.is_active) !== 1 || new Date(session.expires_at) <= new Date())) session = null;
    if (session) {
      if (!session.device_id || presentedDevice !== session.device_id) return res.status(401).json({ error: 'This session is not bound to the registered browser device.' });
    } else {
      const trusted = store.query(
        `SELECT td.user_id,td.device_id,td.expires_at,u.role,u.name,u.username,u.first_name,u.last_name,u.is_owner,u.is_active,u.permissions_json,u.created_at,u.email,u.email_verified
         FROM trusted_devices_v2 td JOIN users u ON u.id=td.user_id
         WHERE td.token_hash=? AND td.device_id=? AND td.revoked_at IS NULL`,
        [tokenHash, presentedDevice]
      );
      if (!trusted || Number(trusted.is_active) !== 1 || new Date(trusted.expires_at) <= new Date()) {
        return res.status(401).json({ error: 'Session expired or invalid' });
      }
      session = { ...trusted, session_id: null, last_seen_at: nowIso() };
      store.run('UPDATE trusted_devices_v2 SET last_seen_at=? WHERE device_id=? AND user_id=?', [nowIso(), presentedDevice, trusted.user_id]);
    }
    req.user = session; req.rawToken = raw;
    if (session.session_id) {
      liveSeen.set(Number(session.session_id), Date.now());
      if (liveSeen.size > 20000) { const cutoff = Date.now() - 7 * 86400000; for (const [id, seen] of liveSeen) if (seen < cutoff) liveSeen.delete(id); }
    }
    if (!security.roleAllowed(requiredRole, session.role)) return res.status(403).json({ error: 'Insufficient permissions' });
    next();
  };
}
function hasPermission(user, permission) {
  if (Number(user?.is_owner) === 1 || user?.role === 'owner') return true;
  if (user?.role !== 'admin') return false;
  try { const list = JSON.parse(user.permissions_json || '[]'); return Array.isArray(list) && (list.includes('*') || list.includes(permission)); } catch { return false; }
}
function createSession(userId, deviceId) {
  if (typeof deviceId !== 'string' || !/^[a-f0-9-]{32,64}$/i.test(deviceId)) throw new Error('INVALID_DEVICE_ID');
  const token = security.token(); const at = nowIso();
  const expires = new Date(Date.now() + sessionHours * 3600000).toISOString();
  store.batch(() => {
    // Each browser has its own session; signing in on one device does not sign out other trusted devices.
    store.run('UPDATE sessions SET revoked_at=? WHERE user_id=? AND device_id=? AND revoked_at IS NULL', [at, userId, deviceId]);
    store.run('INSERT INTO sessions(user_id,token_hash,expires_at,created_at,device_id,last_seen_at) VALUES(?,?,?,?,?,?)', [userId, security.tokenHash(token), expires, at, deviceId, at]);
    store.run('UPDATE users SET last_login_at=? WHERE id=?', [at,userId]);
  });
  const sessionId=store.query('SELECT last_insert_rowid() AS id')?.id; if(sessionId) liveSeen.set(Number(sessionId),Date.now());
  return { token, expires_at: expires };
}
function parseCourseRow(row) {
  if (!row) return null;
  try { return { ...row, content: JSON.parse(row.content_json) }; } catch { return null; }
}

app.get('/health', (req, res) => res.json({ status: 'ok', service: 'V ACADEMY API', version: '14.4.0' }));

// Published course prompts are public; assessment scoring keys stay in the private backend directory.
app.get('/api/courses/ai-foundations', (req, res) => {
  const row = parseCourseRow(store.query('SELECT course_id,title,status,published_content_json AS content_json,published_version AS version,updated_at FROM course_documents WHERE course_id=? AND published_content_json IS NOT NULL', ['ai-foundations']));
  if (!row) return res.status(404).json({ error: 'Published course not found' });
  res.json({ course: row.content, version: row.version, updated_at: row.updated_at });
});


const TRUSTED_DEVICE_DAYS = Math.min(365, Math.max(30, Number(process.env.TRUSTED_DEVICE_DAYS || 180)));
const EMAIL_CODE_MINUTES = 10;
function emailCodeHash(challengeId, code) {
  const pepper = process.env.EMAIL_CODE_SECRET || process.env.CERTIFICATE_SIGNING_SECRET || '';
  if (pepper.length < 32) throw new Error('EMAIL_NOT_CONFIGURED');
  return crypto.createHmac('sha256', pepper).update(`${challengeId}:${code}`).digest('hex');
}
function maskEmail(email) {
  const [name, domain] = String(email || '').split('@');
  if (!domain) return 'ایمیل ثبت‌شده';
  return `${name.slice(0, 2)}***@${domain}`;
}
async function deliverEmailCode(email, code, purpose) {
  const subject = purpose === 'register' ? 'کد تأیید ثبت‌نام V ACADEMY' :
    purpose === 'login' ? 'کد ورود امن V ACADEMY' : 'تأیید ایمیل V ACADEMY';
  const html = `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;padding:28px;color:#173b55"><h2>V ACADEMY</h2><p>کد یک‌بارمصرف شما:</p><div style="font-size:32px;font-weight:bold;letter-spacing:8px;padding:18px;background:#f1f7fc;border-radius:12px;text-align:center">${code}</div><p>این کد تا ${EMAIL_CODE_MINUTES} دقیقه معتبر است. آن را در اختیار هیچ‌کس قرار ندهید.</p><small>اگر این درخواست متعلق به شما نیست، این پیام را نادیده بگیرید.</small></div>`;
  try {
    await vMail.sendMail({ to: email, subject, html });
  } catch (error) {
    // Keep provider diagnostics in Render logs, but never expose secrets to the browser.
    console.error('[V Mail Engine] Verification email could not be sent:', error.code || error.message);
    if (error.code === 'MAIL_NOT_CONFIGURED' || error.code === 'MAIL_SENDER_INVALID') {
      throw new Error('EMAIL_NOT_CONFIGURED');
    }
    throw new Error('EMAIL_DELIVERY_FAILED');
  }
}

async function createEmailChallenge({ userId = null, email, purpose, payload = null, deviceId }) {
  const id = crypto.randomUUID();
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  const expires = new Date(Date.now() + EMAIL_CODE_MINUTES * 60000).toISOString();
  const codeHash = emailCodeHash(id, code);
  // Persist the one-time challenge before sending mail. If mail delivery fails,
  // remove the challenge so no unsent code can later be accepted.
  store.run(
    'INSERT INTO auth_challenges(id,user_id,email,purpose,code_hash,payload_json,device_id,expires_at,attempts,created_at) VALUES(?,?,?,?,?,?,?,?,0,?)',
    [id, userId, email, purpose, codeHash, payload ? JSON.stringify(payload) : null, deviceId, expires, nowIso()]
  );
  try { await deliverEmailCode(email, code, purpose); }
  catch (error) { try { store.run('DELETE FROM auth_challenges WHERE id=?', [id]); } catch (_) {} throw error; }
  return { challenge_id: id, masked_email: maskEmail(email), expires_at: expires };
}
function checkEmailChallenge(challenge, code) {
  if (!challenge || new Date(challenge.expires_at) <= new Date() || Number(challenge.attempts) >= 5) return false;
  const valid = typeof code === 'string' && /^\d{6}$/.test(code) &&
    crypto.timingSafeEqual(Buffer.from(challenge.code_hash), Buffer.from(emailCodeHash(challenge.id, code)));
  if (!valid) store.run('UPDATE auth_challenges SET attempts=attempts+1 WHERE id=?', [challenge.id]);
  return valid;
}
function createTrustedDevice(userId, deviceId) {
  // A browser may be trusted for more than one account. Each account/device pair
  // has its own random token; there is no global one-account-per-browser lock.
  const trustedToken = security.token();
  const at = nowIso();
  const expires = new Date(Date.now() + TRUSTED_DEVICE_DAYS * 86400000).toISOString();
  store.run(
    `INSERT INTO trusted_devices_v2(user_id,device_id,token_hash,expires_at,created_at,last_seen_at,revoked_at)
     VALUES(?,?,?,?,?,?,NULL)
     ON CONFLICT(user_id,device_id) DO UPDATE SET token_hash=excluded.token_hash,
       expires_at=excluded.expires_at,last_seen_at=excluded.last_seen_at,revoked_at=NULL`,
    [userId, deviceId, security.tokenHash(trustedToken), expires, at, at]
  );
  return { trusted_token: trustedToken, trusted_expires_at: expires };
}
function completeLogin(user, deviceId) {
  let result;
  // Account/session/device credentials are committed in one durable transaction.
  store.batch(() => {
    const trusted = createTrustedDevice(user.id, deviceId);
    const session = createSession(user.id, deviceId);
    const safe = store.query('SELECT id,name,role,username,first_name,last_name,is_owner,is_active,permissions_json,email,email_verified,created_at FROM users WHERE id=?', [user.id]);
    if (!safe) throw new Error('LOGIN_USER_DISAPPEARED');
    result = { user: publicUser(safe), ...session, ...trusted };
  });
  return result;
}

app.post('/api/auth/register/start', authLimiter, async (req, res) => {
  const { username, password, device_id } = req.body || {};
  const un = security.normalizeUsername(username);
  const email = security.normalizeEmail(req.body?.email);
  if (!security.validUsername(un) || !security.validPassword(password) || !security.validEmail(email) ||
      typeof device_id !== 'string' || !/^[a-f0-9-]{32,64}$/i.test(device_id)) {
    return res.status(400).json({ error: 'نام کاربری، ایمیل معتبر، رمز عبور و شناسه دستگاه لازم است.' });
  }
  if (store.query('SELECT id FROM users WHERE lower(username)=?', [un])) return res.status(409).json({ error: 'این نام کاربری قبلاً ثبت شده است. نام دیگری انتخاب کنید.' });
  if (store.query('SELECT id FROM users WHERE lower(email)=?', [email])) return res.status(409).json({ error: 'این ایمیل قبلاً برای یک حساب استفاده شده است.' });
  // Device reassignment is handled only after the email OTP is verified.
  // This avoids blocking legitimate account switching on the same browser.
  try {
    const payload = { username: un, email, password_hash: bcrypt.hashSync(password, 12) };
    const challenge = await createEmailChallenge({ email, purpose: 'register', payload, deviceId: device_id });
    res.status(202).json({ requires_email_verification: true, ...challenge });
  } catch (error) {
    const message = error.message === 'EMAIL_NOT_CONFIGURED'
      ? 'سرویس ارسال ایمیل هنوز پیکربندی نشده است. لطفاً با پشتیبانی تماس بگیرید.'
      : 'ارسال کد تأیید انجام نشد. چند دقیقه بعد دوباره تلاش کنید.';
    res.status(503).json({ error: message });
  }
});

app.post('/api/auth/register/verify', authLimiter, (req, res) => {
  const { challenge_id, code } = req.body || {};
  const challenge = typeof challenge_id === 'string'
    ? store.query('SELECT * FROM auth_challenges WHERE id=? AND purpose="register"', [challenge_id]) : null;
  if (!checkEmailChallenge(challenge, code)) return res.status(400).json({ error: 'کد تأیید نادرست یا منقضی شده است.' });
  let payload;
  try { payload = JSON.parse(challenge.payload_json || '{}'); } catch { payload = null; }
  if (!payload || !security.validUsername(payload.username) || !security.validEmail(payload.email) ||
      store.query('SELECT id FROM users WHERE lower(username)=?', [payload.username]) ||
      store.query('SELECT id FROM users WHERE lower(email)=?', [payload.email])) {
    store.run('DELETE FROM auth_challenges WHERE id=?', [challenge.id]);
    return res.status(409).json({ error: 'اطلاعات ثبت‌نام دیگر قابل استفاده نیست؛ دوباره تلاش کنید.' });
  }
  try {
    let authData;
    const at = nowIso();
    store.batch(() => {
      const isPartnerAdmin = PARTNER_ADMIN_USERNAMES.has(payload.username);
      store.run(
        'INSERT INTO users(name,phone,password_hash,role,created_at,username,first_name,last_name,device_id,is_active,permissions_json,email,email_verified,is_owner) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        [payload.username, `account:${payload.username}`, payload.password_hash, isPartnerAdmin ? 'owner' : 'student', at,
          payload.username, payload.username, '', null, 1, isPartnerAdmin ? '["*"]' : '[]', payload.email, 1, isPartnerAdmin ? 1 : 0]
      );
      const user = store.query('SELECT * FROM users WHERE lower(username)=?', [payload.username]);
      if (!user) throw new Error('REGISTERED_USER_NOT_FOUND');
      authData = completeLogin(user, challenge.device_id);
      store.run('DELETE FROM auth_challenges WHERE id=?', [challenge.id]);
    });
    return res.status(201).json(authData);
  } catch (error) {
    if (/idx_users_username_lower|idx_users_email_lower|users\.username|users\.email/i.test(String(error.message || ''))) {
      return res.status(409).json({ error: 'این نام کاربری یا ایمیل قبلاً ثبت شده است.' });
    }
    console.error('Registration verification failed:', error.message);
    return res.status(500).json({ error: 'ساخت حساب انجام نشد. دوباره تلاش کنید.' });
  }
});

app.post('/api/auth/login', authLimiter, async (req, res) => {
  const identifier = typeof req.body?.identifier === 'string' ? req.body.identifier.trim().toLowerCase() : '';
  const { password, device_id } = req.body || {};
  const identifierValid = security.validUsername(identifier) || security.validEmail(identifier);
  if (!identifierValid || typeof password !== 'string' || password.length < 1 ||
      typeof device_id !== 'string' || !/^[a-f0-9-]{32,64}$/i.test(device_id)) {
    return res.status(400).json({ error: 'نام کاربری یا ایمیل، رمز عبور و شناسه دستگاه لازم است.' });
  }
  const user = store.query(
    'SELECT * FROM users WHERE (lower(username)=? OR lower(email)=?) LIMIT 1',
    [identifier, identifier]
  );
  // Keep login failures uniform and reduce account-enumeration timing differences.
  const passwordMatches = bcrypt.compareSync(password, user?.password_hash || DUMMY_PASSWORD_HASH);
  if (!user || Number(user.is_active) !== 1 || !passwordMatches) {
    return res.status(401).json({ error: 'نام کاربری/ایمیل یا رمز عبور نادرست است.' });
  }
  if (!user.email || !security.validEmail(user.email)) {
    return res.status(403).json({ error: 'برای این حساب ایمیل معتبری ثبت نشده است؛ برای اتصال ایمیل با پشتیبانی تماس بگیرید.' });
  }
  // A verified browser may sign in with password without repeating email OTP.
  // New browsers always receive the second factor by email.
  const presentedTrustedToken = req.body?.trusted_token;
  if (security.validToken(presentedTrustedToken)) {
    const trusted = store.query(
      'SELECT user_id,expires_at FROM trusted_devices_v2 WHERE user_id=? AND device_id=? AND token_hash=? AND revoked_at IS NULL',
      [user.id, device_id, security.tokenHash(presentedTrustedToken)]
    );
    if (trusted && new Date(trusted.expires_at) > new Date()) {
      return res.json(completeLogin(user, device_id));
    }
  }
  try {
    // Any browser not covered by a valid account-specific trust token must pass email OTP.
    const challenge = await createEmailChallenge({ userId: user.id, email: user.email, purpose: 'login', deviceId: device_id });
    return res.status(202).json({ requires_email_verification: true, ...challenge });
  } catch (error) {
    const message = error.message === 'EMAIL_NOT_CONFIGURED'
      ? 'سرویس ارسال ایمیل هنوز پیکربندی نشده است. لطفاً با پشتیبانی تماس بگیرید.'
      : 'ارسال کد ورود انجام نشد. چند دقیقه بعد دوباره تلاش کنید.';
    return res.status(503).json({ error: message });
  }
});

app.post('/api/auth/login/verify', authLimiter, (req, res) => {
  const { challenge_id, code } = req.body || {};
  const challenge = typeof challenge_id === 'string'
    ? store.query('SELECT * FROM auth_challenges WHERE id=? AND purpose="login"', [challenge_id]) : null;
  if (!checkEmailChallenge(challenge, code)) return res.status(400).json({ error: 'کد تأیید نادرست است، منقضی شده یا بیش از حد تلاش شده است.' });
  const user = store.query('SELECT * FROM users WHERE id=? AND is_active=1', [challenge.user_id]);
  if (!user || !user.email || !security.validEmail(user.email)) {
    store.run('DELETE FROM auth_challenges WHERE id=?', [challenge.id]);
    return res.status(403).json({ error: 'حساب برای ورود ایمیلی آماده نیست.' });
  }
  try {
    let authData;
    store.batch(() => {
      store.run('UPDATE users SET email_verified=1 WHERE id=?', [user.id]);
      const refreshedUser = store.query('SELECT * FROM users WHERE id=?', [user.id]);
      authData = completeLogin(refreshedUser, challenge.device_id);
      store.run('DELETE FROM auth_challenges WHERE id=?', [challenge.id]);
    });
    return res.json(authData);
  } catch (error) {
    console.error('Login verification could not be committed:', error.message);
    return res.status(500).json({ error: 'ورود تأیید شد اما ذخیره نشست کامل نشد؛ کد را دوباره وارد کن یا دوباره وارد شو.' });
  }
});

app.post('/api/auth/device/restore', authLimiter, (req, res) => {
  const { device_id, trusted_token } = req.body || {};
  if (typeof device_id !== 'string' || !/^[a-f0-9-]{32,64}$/i.test(device_id) || !security.validToken(trusted_token)) {
    return res.status(400).json({ error: 'اطلاعات دستگاه مورداعتماد معتبر نیست.' });
  }
  const row = store.query(
    'SELECT td.user_id,td.expires_at,u.is_active FROM trusted_devices_v2 td JOIN users u ON u.id=td.user_id WHERE td.device_id=? AND td.token_hash=? AND td.revoked_at IS NULL',
    [device_id, security.tokenHash(trusted_token)]
  );
  if (!row || Number(row.is_active) !== 1 || new Date(row.expires_at) <= new Date()) {
    return res.status(401).json({ error: 'این دستگاه دیگر مورداعتماد نیست؛ دوباره با ایمیل وارد شو.' });
  }
  store.run('UPDATE trusted_devices_v2 SET last_seen_at=? WHERE device_id=? AND user_id=?', [nowIso(), device_id, row.user_id]);
  const user = store.query('SELECT * FROM users WHERE id=?', [row.user_id]);
  res.json({ user: publicUser(user), ...createSession(user.id, device_id) });
});

app.post('/api/auth/email/start', auth(), authLimiter, async (req, res) => {
  const email = security.normalizeEmail(req.body?.email);
  if (!security.validEmail(email)) return res.status(400).json({ error: 'نشانی ایمیل معتبر نیست.' });
  if (store.query('SELECT id FROM users WHERE lower(email)=? AND id<>?', [email, req.user.user_id])) {
    return res.status(409).json({ error: 'این ایمیل قبلاً برای حساب دیگری ثبت شده است.' });
  }
  const current = store.query('SELECT email,email_verified FROM users WHERE id=?', [req.user.user_id]);
  if (current?.email && Number(current.email_verified) === 1 && current.email !== email) {
    return res.status(409).json({ error: 'برای تغییر ایمیل تأییدشده، با یکی از سه شریک مدیر تماس بگیر.' });
  }
  try {
    const challenge = await createEmailChallenge({ userId: req.user.user_id, email, purpose: 'attach_email', deviceId: req.get('x-va-device-id') });
    res.status(202).json({ requires_email_verification: true, ...challenge });
  } catch (error) {
    const message = error.message === 'EMAIL_NOT_CONFIGURED' ? 'ارسال ایمیل هنوز روی Render تنظیم نشده است.' : 'ارسال کد ایمیل انجام نشد. دوباره تلاش کن.';
    res.status(503).json({ error: message });
  }
});
app.post('/api/auth/email/verify', auth(), authLimiter, (req, res) => {
  const { challenge_id, code } = req.body || {};
  const challenge = typeof challenge_id === 'string'
    ? store.query('SELECT * FROM auth_challenges WHERE id=? AND purpose="attach_email" AND user_id=?', [challenge_id, req.user.user_id]) : null;
  if (!checkEmailChallenge(challenge, code)) return res.status(400).json({ error: 'کد ایمیل نادرست است یا منقضی شده است.' });
  if (store.query('SELECT id FROM users WHERE lower(email)=? AND id<>?', [challenge.email, req.user.user_id])) {
    store.run('DELETE FROM auth_challenges WHERE id=?', [challenge.id]);
    return res.status(409).json({ error: 'این ایمیل به حساب دیگری تعلق دارد.' });
  }
  store.run('UPDATE users SET email=?,email_verified=1 WHERE id=?', [challenge.email, req.user.user_id]);
  store.run('DELETE FROM auth_challenges WHERE id=?', [challenge.id]);
  res.json({ status: 'email_verified', email: challenge.email });
});

function publicUser(u) { return { id:u.id, name:u.name, username:u.username, first_name:u.first_name, last_name:u.last_name, role:u.role, is_owner:Number(u.is_owner)===1, email:u.email || null, email_verified:Number(u.email_verified)===1, created_at:u.created_at || null }; }
app.get('/api/me', auth(), (req,res) => { let permissions=[]; try { permissions=JSON.parse(req.user.permissions_json||'[]'); } catch {} res.json({ user: { id:req.user.user_id, name:req.user.name, username:req.user.username, first_name:req.user.first_name, last_name:req.user.last_name, email:req.user.email || null, email_verified:Number(req.user.email_verified)===1, created_at:req.user.created_at || null, role:req.user.role, is_owner:Number(req.user.is_owner)===1, permissions } }); });
app.get('/api/admin/system/storage', auth('owner'), (req,res) => {
  let writable=false; try { fs.accessSync(dataDir, fs.constants.W_OK); writable=true; } catch (_) {}
  const info=store.storageInfo();
  res.json({ database: info.databaseFileName, directory: info.dataDirectoryName, dataDirPath: dataDir, dataDirConfigured: Boolean(process.env.DATA_DIR), directoryWritable: writable, databaseExists: info.fileExists, databaseSizeBytes: info.sizeBytes, databaseLastModifiedAt: info.lastModifiedAt, renderEnvironment: Boolean(process.env.RENDER_SERVICE_ID || process.env.RENDER) });
});
app.post('/api/auth/change-password', auth(), authLimiter, (req,res) => {
  const { current_password, new_password } = req.body || {};
  const account = store.query('SELECT password_hash FROM users WHERE id=?', [req.user.user_id]);
  if (!account || typeof current_password !== 'string' || !bcrypt.compareSync(current_password,account.password_hash)) return res.status(401).json({error:'گذرواژهٔ فعلی نادرست است.'});
  if (!security.validPassword(new_password)) return res.status(400).json({error:'گذرواژهٔ جدید باید بین ۱۲ تا ۱۲۸ نویسه باشد.'});
  store.run('UPDATE users SET password_hash=? WHERE id=?',[bcrypt.hashSync(new_password,12),req.user.user_id]);
  res.json({status:'password_changed'});
});
app.post('/api/auth/logout', auth(), (req, res) => {
  const at = nowIso();
  const currentDevice = req.get('x-va-device-id') || '';
  store.run('UPDATE sessions SET revoked_at=? WHERE user_id=? AND device_id=? AND revoked_at IS NULL', [at, req.user.user_id, currentDevice]);
  store.run('UPDATE trusted_devices_v2 SET revoked_at=? WHERE device_id=? AND user_id=? AND revoked_at IS NULL',
    [at, currentDevice, req.user.user_id]);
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


// V8: multi-disciplinary curriculum, per-subject assessment, active sessions, RBAC and broadcasts.
function readSubject(subjectId) {
  if (!/^[a-z0-9-]{2,64}$/.test(subjectId)) return null;
  try {
    const stored=store?.query('SELECT published_content_json FROM curriculum_documents WHERE subject_id=?',[subjectId]);
    if(stored) return stored.published_content_json ? JSON.parse(stored.published_content_json) : null;
    return JSON.parse(fs.readFileSync(path.join(curriculumRoot,'courses',`${subjectId}.json`),'utf8'));
  } catch { return null; }
}
// V AI Cloudflare Workers AI Coach: grounded in V ACADEMY curriculum and the authenticated learner's own progress.
function allowAiCoach(userId) {
  const now=Date.now(), windowMs=60_000, maxRequests=12;
  const recent=(aiCoachRequests.get(userId)||[]).filter(t=>now-t<windowMs);
  if(recent.length>=maxRequests){aiCoachRequests.set(userId,recent);return false;}
  recent.push(now);aiCoachRequests.set(userId,recent);
  if(aiCoachRequests.size>5000){for(const [id,times] of aiCoachRequests){if(!times.length||now-times[times.length-1]>windowMs)aiCoachRequests.delete(id);}}
  return true;
}
function safeJson(value){try{return JSON.parse(value);}catch{return null;}}
app.post('/api/v-ai/coach' , auth(), async (req,res) => {
  const rawSubjectId=String(req.body?.subject_id||'').trim();
  const subjectId=rawSubjectId || 'general-ai';
  const question=String(req.body?.question||'').trim().slice(0,1200);
  const requestedLevel=['beginner','advanced'].includes(req.body?.level)?req.body.level:null;
  if(question.length<3) return res.status(400).json({error:'پرسش باید دست‌کم سه نویسه داشته باشد.'});
  if(!allowAiCoach(req.user.user_id)) return res.status(429).json({error:'درخواست‌های V AI زیاد شده است. یک دقیقه دیگر دوباره امتحان کن.'});
  const isGeneral=subjectId==='general-ai';
  const course=isGeneral?null:readSubject(subjectId);
  if(!isGeneral&&!course) return res.status(404).json({error:'رشتهٔ انتخاب‌شده پیدا نشد.'});
  const tokens=[...new Set(question.toLocaleLowerCase('fa').split(/[^\p{L}\p{N}]+/u).filter(x=>x.length>=2))];
  const candidates=[];
  if(course){
    for(const level of (requestedLevel?[requestedLevel]:['beginner','advanced'])) for(const session of (course[level]?.sessions||[])) for(const stage of (session.stages||[])){
      const title=(session.title+' '+stage.title).toLocaleLowerCase('fa');
      const body=[stage.content,stage.workedExample,stage.activity,stage.watchOut].join(' ').toLocaleLowerCase('fa');
      let score=0; for(const t of tokens){if(title.includes(t))score+=5;if(body.includes(t))score+=1;}
      if(score>0)candidates.push({score,level,session,stage});
    }
  }
  candidates.sort((a,b)=>b.score-a.score);
  const match=candidates[0]||null;
  const level=match?.level||requestedLevel||'beginner';
  let completed=0,total=0,next=null;
  if(course){
    completed=store.query('SELECT COUNT(*) AS n FROM curriculum_stage_progress WHERE user_id=? AND subject_id=? AND level=? AND completed=1',[req.user.user_id,subjectId,level])?.n||0;
    total=level==='advanced'?80:30;
    next=match?null:(course.beginner?.sessions||[]).find(session=>!(session.stages||[]).every(st=>store.query('SELECT completed FROM curriculum_stage_progress WHERE user_id=? AND subject_id=? AND level="beginner" AND session_no=? AND stage_id=? AND completed=1',[req.user.user_id,subjectId,session.number,st.id])))||(course.beginner?.sessions||[])[0];
  }
  const courseMatch=match?{level:match.level,sessionNumber:match.session.number,sessionTitle:match.session.title,stageId:match.stage.id,stageTitle:match.stage.title,explanation:match.stage.content,workedExample:match.stage.workedExample,watchOut:match.stage.watchOut,courseUrl:`subject.html?id=${encodeURIComponent(course.id)}&level=${match.level}&session=${match.session.number}`}:(course?{level:'beginner',sessionNumber:next?.number||1,sessionTitle:next?.title||'شروع مسیر',stageTitle:next?.stages?.[0]?.title||'کشف مفهوم',explanation:'در محتوای این رشته تطابق مستقیمی پیدا نشد؛ V AI می‌تواند سؤال را به‌صورت عمومی توضیح دهد و در صورت نیاز مسیر درس مرتبط را پیشنهاد کند.',courseUrl:`subject.html?id=${encodeURIComponent(course.id)}&level=beginner&session=${next?.number||1}`}:null);
  const progress={completed,total,percent:total?Math.round(completed/total*100):0};
  const recentRows=store.all('SELECT question,response_json FROM ai_tutor_history WHERE user_id=? AND subject_id=? ORDER BY id DESC LIMIT 4',[req.user.user_id,subjectId]).reverse();
  const conversation=recentRows.map(row=>({question:String(row.question||'').slice(0,1200),answer:String(safeJson(row.response_json)?.answer||'').slice(0,1800)})).filter(x=>x.question);
  let learnerContext={completedStages:completed,level:course?level:'not_assigned',subjectProgressPercent:progress.percent,recentAssessment:null};
  if(course){try {const assessment=store.query('SELECT score,total FROM subject_placements WHERE user_id=? AND subject_id=? ORDER BY completed_at DESC LIMIT 1',[req.user.user_id,subjectId]);if(assessment) learnerContext.recentAssessment={score:assessment.score,total:assessment.total};} catch {}}
  const curriculumContext=match?{session:match.session.title,stage:match.stage.title,content:String(match.stage.content||'').slice(0,4500),workedExample:String(match.stage.workedExample||'').slice(0,1800),watchOut:String(match.stage.watchOut||'').slice(0,800)}:(course?{suggestedSession:courseMatch?.sessionTitle||'شروع مسیر'}:{subjects:(curriculumCatalog?.subjects||[]).map(item=>item.title),note:'پرسش عمومی؛ فقط در صورت مرتبط بودن از این داده‌ها استفاده کن.'});
  const siteContext={
    name:'V ACADEMY',
    purpose:'سامانهٔ یادگیری فارسی برای آموزش مرحله‌ای، تمرین و پیگیری پیشرفت.',
    subjects:(curriculumCatalog?.subjects||[]).map(item=>item.title),
    navigation:[
      {title:'خانه',path:'home.html'},
      {title:'رشته‌های آموزشی',path:'catalog.html'},
      {title:'دستیار هوشمند',path:'v-ai.html'},
      {title:'داشبورد',path:'dashboard.html'},
      {title:'مرکز یادگیری',path:'learning-hub-v11.html'},
      {title:'مقالات',path:'articles.html'},
      {title:'فعالیت‌ها',path:'activities.html'},
      {title:'پروفایل',path:'profile.html'},
      {title:'گواهینامه',path:'certificate.html'}
    ],
    learningStructure:{beginnerSessions:10,beginnerStagesPerSession:3,advancedSessions:20,advancedStagesPerSession:4},
    features:['ثبت‌نام و ورود','انتخاب رشته و مسیر یادگیری','آزمون تعیین سطح','ثبت پیشرفت آموزشی','آزمون پایانی','گواهی داخلی آکادمی','مقالات و فعالیت‌های آموزشی','دستیار V AI'],
    adminNote:'صفحهٔ پنل مدیریت فقط برای حساب‌هایی با مجوز مدیریتی است.'
  };
  const academyFaq=isGeneral?quickAcademyAnswer(question,curriculumCatalog?.subjects||[]):null;
  const fallbackAnswer=match?`بیا با هم این مبحث رو قدم‌به‌قدم بررسی کنیم.\n\n${match.stage.content||''}${match.stage.workedExample?'\n\nمثال: '+match.stage.workedExample:''}${match.stage.watchOut?'\n\nنکته مهم: '+match.stage.watchOut:''}\n\nاگر بخشی هنوز مبهمه، همون قسمت رو بگو تا ساده‌تر بازش کنم.`:(course?`برای پاسخ دقیق‌تر، این سؤال رو می‌تونیم از مسیر «${courseMatch?.sessionTitle||course.title}» بررسی کنیم.`:academyFaq);
  let answer=fallbackAnswer, aiMode='local-fallback', aiError=null;
  const cloudflareConfigured=Boolean(process.env.CF_ACCOUNT_ID&&process.env.CF_API_TOKEN);
  if(cloudflareConfigured){
    try {
      answer=await generateCloudflareAnswer({
        accountId:process.env.CF_ACCOUNT_ID,
        apiToken:process.env.CF_API_TOKEN,
        model:process.env.CF_AI_MODEL||DEFAULT_MODEL,
        question,
        subjectTitle:course?.title||'پرسش عمومی',
        level,
        progress:learnerContext,
        curriculum:curriculumContext,
        siteContext,
        conversation,
        timeoutMs:Number(process.env.CF_AI_TIMEOUT_MS||35000)
      });
      aiMode='cloudflare-workers-ai';
    } catch (error) {
      aiError=error?.code||'provider_unavailable';
      console.warn('V AI Cloudflare Workers AI unavailable; using local tutor fallback.', aiError, error?.status||'');
    }
  } else {
    aiError='ai_not_configured';
  }
  if(aiMode==='local-fallback'&&academyFaq){answer=academyFaq;aiMode='academy-faq';}
  // Do not pretend a generic canned sentence is an AI answer when the provider is down.
  if(aiMode==='local-fallback'&&!answer){
    const messages={
      ai_not_configured:'اتصال هوش مصنوعی روی سرور هنوز تنظیم نشده است. مدیر سامانه باید متغیرهای Cloudflare Workers AI را در Render بررسی کند.',
      invalid_api_token:'کلید دسترسی Cloudflare معتبر نیست. مدیر سامانه باید توکن سرور را بررسی کند.',
      cloudflare_permission_or_model_access:'توکن Cloudflare اجازهٔ اجرای این مدل را ندارد یا مدل برای حساب فعال نیست.',
      cloudflare_model_not_found:'مدل تنظیم‌شده در Cloudflare پیدا نشد. نام مدل را در تنظیمات Render بررسی کنید.',
      cloudflare_rate_or_daily_limit:'سهمیه یا ظرفیت موقت Cloudflare به پایان رسیده است. کمی بعد دوباره تلاش کن.',
      cloudflare_capacity_or_service_error:'سرویس هوش مصنوعی Cloudflare موقتاً پاسخ‌گو نیست. کمی بعد دوباره تلاش کن.',
      timeout:'پاسخ هوش مصنوعی بیش از حد طول کشید. دوباره تلاش کن.',
      network_error:'ارتباط سرور با Cloudflare برقرار نشد. اتصال و وضعیت سرویس را بررسی کن.'
    };
    return res.status(503).json({error:messages[aiError]||'در حال حاضر پاسخ هوشمند در دسترس نیست. کمی بعد دوباره تلاش کن.',code:aiError,provider:'cloudflare-workers-ai'});
  }
  const coachResult={engine:'V ACADEMY V AI',engineVersion:'14.4.0',mode:aiMode,answer,aiError,subject:course?{id:course.id,title:course.title}:null,query:question,match:courseMatch,matchedItems:candidates.slice(0,3).map(x=>({level:x.level,session:x.session.title,stage:x.stage.title,score:x.score})),progress,studyPlan:course?['هدف این مبحث را در یک جمله مشخص کن.','توضیح و مثال را بخوان و نکته‌های مهم را یادداشت کن.','بدون نگاه‌کردن، مفهوم را با زبان خودت توضیح بده.','یک تمرین حل کن و اگر جایی گیر کردی از V AI کمک بگیر.']:[]};
  store.run('INSERT INTO ai_tutor_history(user_id,subject_id,question,response_json,created_at) VALUES(?,?,?,?,?)',[req.user.user_id,subjectId,question,JSON.stringify(coachResult),nowIso()]);
  res.json(coachResult);
});
app.get('/api/v-ai/history',auth(),(req,res)=>{
  const rows=store.all('SELECT id,subject_id,question,response_json,created_at FROM ai_tutor_history WHERE user_id=? ORDER BY created_at DESC LIMIT 30',[req.user.user_id]);
  res.json({history:rows.map(x=>({id:x.id,subjectId:x.subject_id,question:x.question,createdAt:x.created_at,response:(()=>{try{return JSON.parse(x.response_json)}catch{return null}})()}))});
});
app.get('/api/v-ai/status', auth(), (req,res)=>{const configured=Boolean(process.env.CF_ACCOUNT_ID&&process.env.CF_API_TOKEN);const provider=configured?'cloudflare-workers-ai':'local-curriculum-fallback';const model=configured?(process.env.CF_AI_MODEL||DEFAULT_MODEL):null;res.json({name:'V ACADEMY V AI',version:'14.4.0',mode:provider,generativeModelConfigured:configured,generativeModelConnected:null,connectionCheck:'performed-on-first-message',model,provider,paidApiRequired:false,status:configured?'configured':'needs-configuration',capabilities:['general-conversation','multi-turn-conversation','website-help','conversational-tutor','curriculum-grounding','learner-progress-context','private-chat-history']});});

// V10: privacy-preserving local AI features. No paid model or API key is required.
function v10Tokens(value) {
  return [...new Set(String(value||'').toLocaleLowerCase('fa').split(/[^\p{L}\p{N}]+/u).filter(x=>x.length>2))];
}
function v10Shuffle(items) {
  const copy=[...items]; for(let i=copy.length-1;i>0;i--){const j=crypto.randomInt(i+1);[copy[i],copy[j]]=[copy[j],copy[i]];} return copy;
}
app.get('/api/v-ai/insights', auth('student'), (req,res)=>{
  const stages=store.all('SELECT subject_id,level,session_no,stage_id,updated_at FROM curriculum_stage_progress WHERE user_id=? AND completed=1',[req.user.user_id]);
  const placements=store.all('SELECT subject_id,score,total,level,completed_at FROM subject_placements WHERE user_id=? ORDER BY completed_at DESC LIMIT 30',[req.user.user_id]);
  const finals=store.all('SELECT subject_id,score,total,percent,submitted_at FROM subject_final_assessments WHERE user_id=? ORDER BY submitted_at DESC LIMIT 30',[req.user.user_id]);
  const quizzes=store.all('SELECT subject_id,quiz_type,score,total,answers_json,submitted_at FROM ai_quiz_attempts WHERE user_id=? ORDER BY submitted_at DESC LIMIT 30',[req.user.user_id]);
  const placementDetails=store.all('SELECT subject_id,answers_json FROM subject_placements WHERE user_id=? ORDER BY completed_at DESC LIMIT 30',[req.user.user_id]);
  const weakCounts={};
  for(const attempt of [...placementDetails,...quizzes]){
    const course=readSubject(attempt.subject_id);if(!course)continue;
    const type=attempt.quiz_type==='final'?'final':'placement',source=type==='final'?course.finalAssessment:course.placement,keys=assessmentKeys[attempt.subject_id]?.[type]||{};
    let answers=[];try{answers=JSON.parse(attempt.answers_json||'[]')}catch{}
    for(const a of answers){const key=keys[a.questionId],question=source?.questions?.find(q=>q.id===a.questionId);if(key&&question&&a.selectedIndex!==key.correctIndex){const concept=question.concept||question.prompt.slice(0,70);const id=attempt.subject_id+'::'+concept;weakCounts[id]||={subjectId:attempt.subject_id,concept,wrong:0};weakCounts[id].wrong++;}}
  }
  const weakTopics=Object.values(weakCounts).sort((a,b)=>b.wrong-a.wrong).slice(0,8);
  const subjects={};
  for(const row of stages){subjects[row.subject_id] ||= {completedStages:0,beginner:0,advanced:0};subjects[row.subject_id].completedStages++;subjects[row.subject_id][row.level]=(subjects[row.subject_id][row.level]||0)+1;}
  for(const row of [...placements,...finals,...quizzes]) subjects[row.subject_id] ||= {completedStages:0,beginner:0,advanced:0};
  const recent=[...placements.map(x=>({...x,type:'placement',date:x.completed_at,percent:Math.round(x.score/x.total*100)})),...finals.map(x=>({...x,type:'final',date:x.submitted_at})),...quizzes.map(x=>({subject_id:x.subject_id,type:'practice',date:x.submitted_at,percent:Math.round(x.score/x.total*100)}))].sort((a,b)=>String(b.date).localeCompare(String(a.date))).slice(0,12);
  const averages=recent.filter(x=>Number.isFinite(x.percent));
  const avg=averages.length?Math.round(averages.reduce((n,x)=>n+x.percent,0)/averages.length):null;
  res.json({summary:{completedStages:stages.length,placementAttempts:placements.length,finalAttempts:finals.length,practiceAttempts:quizzes.length,recentAverage:avg},subjects,recent,weakTopics,recommendations:stages.length===0?['با یک آزمون تعیین سطح شروع کن.','یک رشته انتخاب کن و اولین جلسه را کامل کن.']:['از آزمون تمرینی برای سنجش ماندگاری یادگیری استفاده کن.','جلسه‌های نیمه‌تمام را تکمیل کن.'],generatedAt:nowIso()});
});
app.get('/api/v-ai/study-plan', auth('student'), (req,res)=>{
  const date=String(req.query.date||new Date().toISOString().slice(0,10));
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({error:'تاریخ برنامه معتبر نیست.'});
  const row=store.query('SELECT plan_json,updated_at FROM ai_study_plans WHERE user_id=? AND plan_date=?',[req.user.user_id,date]);
  res.json({date,plan:row?JSON.parse(row.plan_json):[],updatedAt:row?.updated_at||null});
});
app.post('/api/v-ai/study-plan/suggest', auth('student'), (req,res)=>{
  const minutes=Number(req.body?.minutes),subjectId=String(req.body?.subject_id||'');
  if(!validInteger(minutes,30,480))return res.status(400).json({error:'زمان مطالعه باید بین ۳۰ تا ۴۸۰ دقیقه باشد.'});
  const weakRows=store.all('SELECT subject_id,answers_json FROM subject_placements WHERE user_id=? ORDER BY completed_at DESC LIMIT 20',[req.user.user_id]);
  const quizRows=store.all('SELECT subject_id,quiz_type,answers_json FROM ai_quiz_attempts WHERE user_id=? ORDER BY submitted_at DESC LIMIT 20',[req.user.user_id]);
  const weak={};
  for(const attempt of [...weakRows,...quizRows]){const course=readSubject(attempt.subject_id);if(!course)continue;const type=attempt.quiz_type==='final'?'final':'placement',source=type==='final'?course.finalAssessment:course.placement,keys=assessmentKeys[attempt.subject_id]?.[type]||{};let answers=[];try{answers=JSON.parse(attempt.answers_json||'[]')}catch{}for(const a of answers){const key=keys[a.questionId],q=source?.questions?.find(x=>x.id===a.questionId);if(key&&q&&a.selectedIndex!==key.correctIndex){const k=attempt.subject_id+'::'+(q.concept||q.prompt);weak[k]||={subject_id:attempt.subject_id,concept:q.concept||q.prompt,wrong:0};weak[k].wrong++;}}}
  const weakest=Object.values(weak).sort((a,b)=>b.wrong-a.wrong).find(x=>!subjectId||x.subject_id===subjectId);
  const chosenId=subjectId||weakest?.subject_id||store.query('SELECT subject_id FROM curriculum_stage_progress WHERE user_id=? ORDER BY updated_at DESC LIMIT 1',[req.user.user_id])?.subject_id;
  const course=chosenId?readSubject(chosenId):null;if(!course)return res.status(404).json({error:'برای ساخت برنامه، ابتدا یک رشته انتخاب کن.'});
  const progress=store.all('SELECT level,session_no,stage_id FROM curriculum_stage_progress WHERE user_id=? AND subject_id=? AND completed=1',[req.user.user_id,chosenId]);
  const done=new Set(progress.map(x=>`${x.level}:${x.session_no}:${x.stage_id}`));let next=null;
  for(const level of ['beginner','advanced']){for(const session of course[level].sessions){for(const stage of session.stages){if(!done.has(`${level}:${session.number}:${stage.id}`)){next={level,session,stage};break;}}if(next)break;}if(next)break;}
  const tasks=[];let remaining=minutes;
  if(weakest&&weakest.subject_id===chosenId&&remaining>=15){const m=Math.max(15,Math.round(minutes*.3));tasks.push({title:`مرور مبحث ضعیف: ${weakest.concept}`,minutes:m,priority:'high',done:false,subject_id:chosenId});remaining-=m;}
  if(next&&remaining>=15){const m=Math.max(15,Math.round(minutes*.5));tasks.push({title:`مطالعهٔ ${next.stage.title} · ${next.session.title}`,minutes:Math.min(m,remaining),priority:'high',done:false,subject_id:chosenId});remaining-=Math.min(m,remaining);}
  if(remaining>=10)tasks.push({title:'مرور فعال و حل تمرین از مطالب امروز',minutes:remaining,priority:'normal',done:false,subject_id:chosenId});
  if(!tasks.length)tasks.push({title:'مرور درسنامه و تکمیل یک فعالیت آموزشی',minutes,priority:'normal',done:false,subject_id:chosenId});
  res.json({subject:{id:course.id,title:course.title},plan:tasks,generatedFrom:weakest?'weak-topic-and-progress':'learning-progress',notice:'این برنامه بر اساس سوابق واقعی ثبت‌شده ساخته شده است؛ پس از بررسی، آن را ذخیره کن.'});
});
app.put('/api/v-ai/study-plan', auth('student'), (req,res)=>{
  const date=String(req.body?.date||new Date().toISOString().slice(0,10)), tasks=req.body?.plan;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Array.isArray(tasks)||tasks.length>12) return res.status(400).json({error:'ساختار برنامهٔ مطالعاتی معتبر نیست.'});
  const clean=[];
  for(const t of tasks){if(!t||typeof t.title!=='string'||t.title.trim().length<2||t.title.length>120||!validInteger(t.minutes,5,240)||!['high','normal','low'].includes(t.priority))return res.status(400).json({error:'یکی از فعالیت‌ها معتبر نیست.'});clean.push({title:t.title.trim(),minutes:t.minutes,priority:t.priority,done:t.done===true,subject_id:typeof t.subject_id==='string'&&/^[a-z0-9-]{2,64}$/.test(t.subject_id)?t.subject_id:null});}
  const at=nowIso();store.run('INSERT INTO ai_study_plans(user_id,plan_date,plan_json,updated_at) VALUES(?,?,?,?) ON CONFLICT(user_id,plan_date) DO UPDATE SET plan_json=excluded.plan_json,updated_at=excluded.updated_at',[req.user.user_id,date,JSON.stringify(clean),at]);
  res.json({saved:true,date,plan:clean,updatedAt:at});
});
app.get('/api/v-ai/quiz/:subjectId', auth('student'), (req,res)=>{
  const course=readSubject(req.params.subjectId);if(!course)return res.status(404).json({error:'رشته پیدا نشد.'});
  const type=req.query.type==='final'?'final':'placement', source=type==='final'?course.finalAssessment:course.placement, keys=assessmentKeys[course.id]?.[type]||{};
  const sourceQuestions=Array.isArray(source?.questions)?source.questions:[];
  const questions=v10Shuffle(sourceQuestions.filter(q=>keys[q.id]&&Array.isArray(q.options)&&q.options.length===4)).slice(0,Math.min(10,Math.max(5,Number(req.query.count)||10)));
  if(!questions.length)return res.status(404).json({error:'برای این رشته بانک سؤال قابل استفاده موجود نیست.'});
  res.json({quizId:crypto.randomBytes(12).toString('hex'),subject:{id:course.id,title:course.title},type,questions:questions.map(q=>({id:q.id,concept:q.concept||'',prompt:q.prompt,options:q.options})),total:questions.length,notice:'این آزمون تمرینی از بانک سؤال تأییدشدهٔ دوره ساخته شده است؛ پاسخ درست در مرورگر ارسال نمی‌شود.'});
});
app.post('/api/v-ai/quiz/submit', auth('student'), (req,res)=>{
  const {subject_id,type,answers}=req.body||{},course=readSubject(subject_id),quizType=type==='final'?'final':'placement';
  if(!course||!Array.isArray(answers)||answers.length<5||answers.length>10)return res.status(400).json({error:'پاسخ‌های آزمون معتبر نیستند.'});
  const source=quizType==='final'?course.finalAssessment:course.placement,validIds=new Set((source?.questions||[]).map(q=>q.id)),keys=assessmentKeys[subject_id]?.[quizType]||{};let score=0;
  for(const a of answers){if(!a||!validIds.has(a.questionId)||!keys[a.questionId]||!Number.isInteger(a.selectedIndex)||a.selectedIndex<0||a.selectedIndex>3)return res.status(400).json({error:'ساختار پاسخ آزمون معتبر نیست.'});if(answers.filter(x=>x?.questionId===a.questionId).length!==1)return res.status(400).json({error:'پرسش تکراری در پاسخ‌ها وجود دارد.'});if(a.selectedIndex===keys[a.questionId].correctIndex)score++;}
  const at=nowIso(),total=answers.length,percent=Math.round(score/total*100);store.run('INSERT INTO ai_quiz_attempts(user_id,subject_id,quiz_type,score,total,answers_json,submitted_at) VALUES(?,?,?,?,?,?,?)',[req.user.user_id,subject_id,quizType,score,total,JSON.stringify(answers),at]);
  v12Award(req.user.user_id,Math.max(5,percent>=80?30:15),'ai_quiz:'+subject_id);v12Badge(req.user.user_id,'first_quiz');if(percent===100)v12Badge(req.user.user_id,'perfect_score');
  const feedback=answers.map(a=>{const q=source.questions.find(x=>x.id===a.questionId),key=keys[a.questionId];return {questionId:a.questionId,concept:q?.concept||'',correct:a.selectedIndex===key.correctIndex,explanation:key.explanation||q?.explanation||'پاسخ را با متن درس مرور کن.'};});
  res.status(201).json({score,total,percent,feedback,submittedAt:at,advice:percent>=80?'تسلط خوبی نشان دادی؛ برای تثبیت، یک آزمون دشوارتر انجام بده.':percent>=50?'پایه قابل قبول است؛ پاسخ‌های اشتباه را مرور و دوباره تمرین کن.':'بهتر است ابتدا درسنامهٔ این مبحث را بخوانی و سپس آزمون را تکرار کنی.'});
});
app.post('/api/v-ai/essay', auth('student'), (req,res)=>{
  const subjectId=String(req.body?.subject_id||''),prompt=String(req.body?.prompt||'').trim().slice(0,600),answer=String(req.body?.answer||'').trim().slice(0,5000),course=readSubject(subjectId);
  if(!course||prompt.length<5||answer.length<20)return res.status(400).json({error:'رشته، صورت سؤال و پاسخ کامل را وارد کن.'});
  const terms=v10Tokens(prompt+' '+answer),candidates=[];
  for(const level of ['beginner','advanced'])for(const session of course[level].sessions)for(const stage of session.stages){const ref=[stage.title,stage.content,stage.workedExample].join(' '),tokens=v10Tokens(ref);const overlap=terms.filter(t=>tokens.includes(t));if(overlap.length)candidates.push({stage,session,level,overlap:overlap.length,refTokens:tokens.length});}
  candidates.sort((a,b)=>b.overlap-a.overlap);const best=candidates[0];const words=answer.split(/\s+/).filter(Boolean).length;const coverage=best?Math.min(100,Math.round(best.overlap/Math.max(5,Math.min(terms.length,15))*100)):0;const completeness= Math.min(100,Math.round(words/90*100));const score=Math.round(coverage*.7+completeness*.3);
  const feedback=[];if(words<35)feedback.push('پاسخ کوتاه است؛ تعریف، دلیل و یک مثال اضافه کن.');else feedback.push('پاسخ از نظر طول، توضیح قابل بررسی دارد.');if(best)feedback.push(`برای مرور بیشتر، مبحث «${best.stage.title}» از جلسهٔ «${best.session.title}» را بخوان.`);else feedback.push('ارتباط روشنی با کلیدواژه‌های درسنامه پیدا نشد؛ اصطلاحات علمی سؤال را دقیق‌تر به کار ببر.');
  res.json({mode:'local-rubric-estimate',score,criteria:{conceptCoverage:coverage,answerCompleteness:completeness},feedback,reference:best?{session:best.session.title,stage:best.stage.title,courseUrl:`subject.html?id=${encodeURIComponent(subjectId)}&level=${best.level}&session=${best.session.number}`} :null,notice:'این ارزیابی رایگان و محلی است و جایگزین تصحیح انسانی یا مدل زبانی نیست؛ امتیاز برآوردی بر پایهٔ طول پاسخ و هم‌پوشانی واژگان با درسنامه است.'});
});


// V11: integrated roadmap, explainable adaptive sequencing, virtual science labs,
// spaced-repetition flashcards and a server-scored curriculum question bank.
function v11SubjectOr404(id,res){const c=readSubject(id);if(!c){res.status(404).json({error:'رشته پیدا نشد.'});return null;}return c;}
app.get('/api/v11/roadmap/:subjectId',auth('student'),(req,res)=>{
  const course=v11SubjectOr404(req.params.subjectId,res);if(!course)return;
  const rows=store.all('SELECT level,session_no,stage_id,completed,updated_at FROM curriculum_stage_progress WHERE user_id=? AND subject_id=?',[req.user.user_id,course.id]);
  const done=new Set(rows.filter(x=>Number(x.completed)===1).map(x=>`${x.level}:${x.session_no}:${x.stage_id}`));
  const build=level=>course[level].sessions.map(session=>({number:session.number,id:session.id,title:session.title,stages:session.stages.map(stage=>({id:stage.id,title:stage.title,minutes:stage.minutes||stage.estimatedMinutes||7,completed:done.has(`${level}:${session.number}:${stage.id}`),objective:stage.objective||''}))}));
  const beginner=build('beginner'),advanced=build('advanced'),total=[...beginner,...advanced].reduce((n,x)=>n+x.stages.length,0),completed=done.size;
  res.json({subject:{id:course.id,title:course.title},beginner,advanced,summary:{completed,total,percent:total?Math.round(completed/total*100):0}});
});
app.get('/api/v11/adaptive/:subjectId',auth('student'),(req,res)=>{
  const course=v11SubjectOr404(req.params.subjectId,res);if(!course)return;
  const attempts=store.all('SELECT source_type,score,total,submitted_at FROM v11_question_attempts WHERE user_id=? AND subject_id=? ORDER BY submitted_at DESC LIMIT 12',[req.user.user_id,course.id]);
  const quizAttempts=store.all('SELECT quiz_type AS source_type,score,total,submitted_at FROM ai_quiz_attempts WHERE user_id=? AND subject_id=? ORDER BY submitted_at DESC LIMIT 12',[req.user.user_id,course.id]);
  const combined=[...attempts,...quizAttempts].sort((a,b)=>b.submitted_at.localeCompare(a.submitted_at)).slice(0,8);
  const average=combined.length?Math.round(combined.reduce((n,a)=>n+(Number(a.score)/Math.max(1,Number(a.total))*100),0)/combined.length):null;
  const stages=store.all('SELECT level,session_no,stage_id,completed FROM curriculum_stage_progress WHERE user_id=? AND subject_id=? AND completed=1',[req.user.user_id,course.id]);
  const beginnerDone=stages.filter(x=>x.level==='beginner').length;
  const level=average!==null&&average>=85&&beginnerDone>=30?'advanced':'beginner';
  const focus=average===null?'شروع از جلسهٔ اول و ارزیابی پایه':average<60?'مرور مفاهیم پایه و تمرین آسان‌تر':average<85?'تمرین متوسط و تثبیت مباحث':level==='advanced'?'آمادگی برای مسیر پیشرفته و پرسش‌های دشوارتر':'نتیجه خوب است؛ ابتدا مسیر مقدماتی را کامل کن تا مسیر پیشرفته باز شود.';
  const sessionList=course[level].sessions;let next=null;
  for(const session of sessionList){const missing=session.stages.find(stage=>!stages.some(x=>x.level===level&&Number(x.session_no)===Number(session.number)&&x.stage_id===stage.id));if(missing){next={level,sessionNumber:session.number,sessionTitle:session.title,stageId:missing.id,stageTitle:missing.title,minutes:missing.minutes||7};break;}}
  res.json({subject:{id:course.id,title:course.title},adaptive:{level,average,attempts:combined.length,beginnerStagesCompleted:beginnerDone,focus,next,reason:average===null?'هنوز سابقهٔ آزمون کافی وجود ندارد؛ مسیر از سطح پایه آغاز می‌شود.':`میانگین ${average}٪ از ${combined.length} آزمون اخیر مبنای پیشنهاد است.`},recent:combined});
});
function v11SeedCards(userId,course){
  const existing=store.query('SELECT COUNT(*) AS n FROM v11_flashcards WHERE user_id=? AND subject_id=?',[userId,course.id])?.n||0;if(existing>0)return existing;
  const now=nowIso();let count=0;
  store.batch(()=>{for(const level of ['beginner','advanced'])for(const session of course[level].sessions)for(const stage of session.stages){
    const prompts=[stage.checkpointPrompt,stage.reflectionPrompt,stage.objective].filter(x=>typeof x==='string'&&x.trim().length>=12);
    const points=Array.isArray(stage.keyPoints)?stage.keyPoints:[];
    const candidates=[...prompts,...points].slice(0,2);
    candidates.forEach((front,i)=>{const back=[stage.content,stage.workedExample,stage.activity].filter(Boolean).join('\n\n').slice(0,850);if(!back)return;store.run('INSERT OR IGNORE INTO v11_flashcards(user_id,subject_id,front,back,source_stage,due_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)',[userId,course.id,front.slice(0,240),back,`${level}:${session.number}:${stage.id}`,now,now,now]);count++;});
  }});
  return count;
}
app.get('/api/v11/flashcards/:subjectId',auth('student'),(req,res)=>{
  const course=v11SubjectOr404(req.params.subjectId,res);if(!course)return;
  v11SeedCards(req.user.user_id,course);
  const due=store.all('SELECT id,front,back,source_stage,repetitions,interval_days,ease_factor,due_at,last_rating FROM v11_flashcards WHERE user_id=? AND subject_id=? AND due_at<=? ORDER BY due_at,id LIMIT 30',[req.user.user_id,course.id,nowIso()]);
  const total=store.query('SELECT COUNT(*) AS n FROM v11_flashcards WHERE user_id=? AND subject_id=?',[req.user.user_id,course.id])?.n||0;
  const future=store.query('SELECT COUNT(*) AS n FROM v11_flashcards WHERE user_id=? AND subject_id=? AND due_at>?',[req.user.user_id,course.id,nowIso()])?.n||0;
  res.json({subject:{id:course.id,title:course.title},cards:due.map(x=>({...x,repetitions:Number(x.repetitions),intervalDays:Number(x.interval_days)})),summary:{total,due:due.length,scheduled:future},algorithm:'SM-2 spaced repetition'});
});
app.post('/api/v11/flashcards/:cardId/review',auth('student'),(req,res)=>{
  const id=Number(req.params.cardId),quality=req.body?.quality;if(!Number.isInteger(id)||id<1||!Number.isInteger(quality)||quality<0||quality>5)return res.status(400).json({error:'امتیاز مرور باید عددی بین صفر تا پنج باشد.'});
  const card=store.query('SELECT * FROM v11_flashcards WHERE id=? AND user_id=?',[id,req.user.user_id]);if(!card)return res.status(404).json({error:'فلش‌کارت پیدا نشد.'});
  let reps=Number(card.repetitions),interval=Number(card.interval_days),ease=Number(card.ease_factor);
  if(quality<3){reps=0;interval=1;}else{if(reps===0)interval=1;else if(reps===1)interval=6;else interval=Math.max(1,Math.round(interval*ease));reps++;ease=Math.max(1.3,ease+(0.1-(5-quality)*(0.08+(5-quality)*0.02)));}
  const due=new Date(Date.now()+interval*86400000).toISOString(),at=nowIso();store.run('UPDATE v11_flashcards SET repetitions=?,interval_days=?,ease_factor=?,due_at=?,last_rating=?,updated_at=? WHERE id=? AND user_id=?',[reps,interval,ease,due,quality,at,id,req.user.user_id]);
  res.json({saved:true,nextReview:due,intervalDays:interval,repetitions:reps});
});
app.get('/api/v11/questions',auth('student'),(req,res)=>{
  const id=String(req.query.subject_id||''),course=v11SubjectOr404(id,res);if(!course)return;
  const format=['mcq','written','challenge'].includes(req.query.format)?req.query.format:'mcq';
  const type=['placement','final','all'].includes(req.query.type)?req.query.type:'all';
  const concept=String(req.query.concept||'').trim().slice(0,100).toLocaleLowerCase('fa');
  let questions=[];
  if(format==='mcq'){
    const sources=type==='all'?['placement','final']:[type];
    for(const sourceType of sources){const source=sourceType==='final'?course.finalAssessment:course.placement;for(const q of source?.questions||[]){if(!Array.isArray(q.options)||q.options.length!==4)continue;if(concept&&!`${q.concept||''} ${q.prompt}`.toLocaleLowerCase('fa').includes(concept))continue;questions.push({id:q.id,sourceType,concept:q.concept||'عمومی',prompt:q.prompt,options:q.options});}}
  } else {
    const levels=format==='challenge'?['advanced']:['beginner','advanced'];
    for(const level of levels)for(const session of course[level].sessions)for(const stage of session.stages){
      const variants=format==='challenge'?[['challenge',stage.caseStudy||stage.activity]]:[['checkpoint',stage.checkpointPrompt],['reflection',stage.reflectionPrompt]];
      for(const [variant,prompt] of variants){if(typeof prompt!=='string'||prompt.trim().length<15)continue;if(concept&&!`${stage.title} ${prompt}`.toLocaleLowerCase('fa').includes(concept))continue;questions.push({id:`${level}__${session.number}__${stage.id}__${variant}`,sourceType:format,concept:stage.title,level,sessionNumber:session.number,stageId:stage.id,variant,prompt,criteria:stage.successCriteria||[]});}
    }
  }
  const shuffled=v10Shuffle(questions).slice(0,Math.min(30,Math.max(5,Number(req.query.limit)||20)));
  res.json({subject:{id:course.id,title:course.title},format,questions:shuffled,totalAvailable:questions.length,notice:format==='mcq'?'کلید پاسخ در سرور نگهداری می‌شود؛ پاسخ‌ها فقط پس از ارسال تصحیح می‌شوند.':format==='challenge'?'این‌ها چالش‌های پیشرفتهٔ تألیفی بر پایهٔ فعالیت‌های دوره‌اند و سؤال رسمی المپیاد یا سؤال سال‌های گذشته نیستند.':'پرسش‌های تشریحی از اهداف و بازتاب‌های درس استخراج شده‌اند؛ ارزیابی متنی یک برآورد واژگانی است.'});
});
app.post('/api/v11/questions/submit',auth('student'),(req,res)=>{
  const subjectId=String(req.body?.subject_id||''),course=v11SubjectOr404(subjectId,res);if(!course)return;
  const format=['written','challenge'].includes(req.body?.format)?req.body.format:'mcq',answers=req.body?.answers;
  if(!Array.isArray(answers)||answers.length<1||answers.length>30)return res.status(400).json({error:'تعداد پاسخ‌ها معتبر نیست.'});
  if(format!=='mcq'){
    const map=new Map();for(const level of (format==='challenge'?['advanced']:['beginner','advanced']))for(const session of course[level].sessions)for(const stage of session.stages){const variants=format==='challenge'?[['challenge',stage.caseStudy||stage.activity]]:[['checkpoint',stage.checkpointPrompt],['reflection',stage.reflectionPrompt]];for(const [variant,prompt] of variants)if(typeof prompt==='string')map.set(`${level}__${session.number}__${stage.id}__${variant}`,{stage,session,level,prompt});}
    const seen=new Set(),feedback=[];let totalScore=0;for(const a of answers){const ref=map.get(a?.questionId),answer=typeof a?.answer==='string'?a.answer.trim().slice(0,5000):'';if(!ref||seen.has(a.questionId)||answer.length<20)return res.status(400).json({error:'پاسخ تشریحی نامعتبر است یا باید دست‌کم ۲۰ نویسه داشته باشد.'});seen.add(a.questionId);const tokens=v10Tokens(answer),reference=v10Tokens([ref.stage.title,ref.stage.content,ref.stage.workedExample,ref.stage.keyPoints?.join(' ')||''].join(' ')),overlap=tokens.filter(t=>reference.includes(t)).length,coverage=Math.min(100,Math.round(overlap/Math.max(5,Math.min(reference.length,15))*100)),completeness=Math.min(100,Math.round(answer.split(/\s+/).filter(Boolean).length/90*100)),score=Math.round(coverage*.7+completeness*.3);totalScore+=score;feedback.push({questionId:a.questionId,score,criteria:{conceptCoverage:coverage,answerCompleteness:completeness},guidance:ref.stage.successCriteria||[],reference:{session:ref.session.title,stage:ref.stage.title}});}
    const at=nowIso(),average=Math.round(totalScore/answers.length);store.run('INSERT INTO v11_question_attempts(user_id,subject_id,source_type,score,total,answers_json,submitted_at) VALUES(?,?,?,?,?,?,?)',[req.user.user_id,subjectId,format,average,100,JSON.stringify(answers),at]);v12Award(req.user.user_id,Math.max(5,Math.round(average/10)),'question_bank:'+format);v12Badge(req.user.user_id,'first_quiz');if(average===100)v12Badge(req.user.user_id,'perfect_score');return res.status(201).json({format,score:average,total:100,percent:average,feedback,notice:'امتیاز تشریحی برآورد محلی بر اساس پوشش مفاهیم و کامل‌بودن پاسخ است؛ جایگزین ارزیابی انسانی یا مدل زبانی نیست.'});
  }
  let score=0;const feedback=[];const seen=new Set();
  for(const a of answers){const sourceType=a?.sourceType==='final'?'final':'placement',source=sourceType==='final'?course.finalAssessment:course.placement,key=assessmentKeys[subjectId]?.[sourceType]?.[a?.questionId],q=source?.questions?.find(x=>x.id===a?.questionId);if(!q||!key||seen.has(`${sourceType}:${a.questionId}`)||!Number.isInteger(a.selectedIndex)||a.selectedIndex<0||a.selectedIndex>3)return res.status(400).json({error:'پاسخ نامعتبر یا تکراری است.'});seen.add(`${sourceType}:${a.questionId}`);const correct=a.selectedIndex===key.correctIndex;if(correct)score++;feedback.push({questionId:a.questionId,concept:q.concept||'',correct,explanation:key.explanation||q.explanation||'برای مرور، درسنامهٔ همین مفهوم را بخوان.'});}
  const at=nowIso();store.run('INSERT INTO v11_question_attempts(user_id,subject_id,source_type,score,total,answers_json,submitted_at) VALUES(?,?,?,?,?,?,?)',[req.user.user_id,subjectId,'mcq',score,answers.length,JSON.stringify(answers),at]);v12Award(req.user.user_id,Math.max(5,Math.round(score/answers.length*20)),'question_bank:mcq');v12Badge(req.user.user_id,'first_quiz');if(score===answers.length)v12Badge(req.user.user_id,'perfect_score');
  res.status(201).json({format:'mcq',score,total:answers.length,percent:Math.round(score/answers.length*100),feedback,submittedAt:at});
});

function validateCurriculumDocument(course, subjectId) {
  const errors=[];
  if(!course||course.id!==subjectId||typeof course.title!=='string') return {valid:false,errors:['شناسه یا عنوان رشته معتبر نیست.']};
  for(const [level,count,stages] of [['beginner',10,3],['advanced',20,4]]){
    const part=course[level];
    if(!part||!Array.isArray(part.sessions)||part.sessions.length!==count) errors.push(`${level}: باید دقیقاً ${count} جلسه وجود داشته باشد.`);
    (part?.sessions||[]).forEach((session,index)=>{
      if(!session.id||!session.title||!Array.isArray(session.stages)||session.stages.length!==stages) errors.push(`${level} session ${index+1}: ساختار جلسه یا تعداد مراحل نادرست است.`);
      (session.stages||[]).forEach((stage,j)=>{if(!stage.id||!stage.title||typeof stage.content!=='string'||stage.content.length<40||stage.content.length>8000||/<\/?[a-z][^>]*>/i.test(stage.content))errors.push(`${level} session ${index+1}, stage ${j+1}: محتوای مرحله نامعتبر است.`);});
    });
  }
  if(!Array.isArray(course.placement?.questions)||course.placement.questions.length!==10) errors.push('آزمون تعیین‌سطح باید ۱۰ پرسش داشته باشد.');
  if(!Array.isArray(course.finalAssessment?.questions)||course.finalAssessment.questions.length!==10) errors.push('آزمون پایانی باید ۱۰ پرسش داشته باشد.');
  return {valid:errors.length===0,errors:errors.slice(0,100)};
}
function requirePermission(req,res,permission) {
  if (hasPermission(req.user,permission)) return true;
  res.status(403).json({error:'این دسترسی برای حساب شما فعال نیست.'}); return false;
}
app.get('/api/curriculum', (req,res) => {
  if (!curriculumCatalog) return res.status(503).json({error:'Curriculum catalogue unavailable'});
  res.json({catalog:curriculumCatalog});
});
app.get('/api/curriculum/:subjectId', (req,res) => {
  const course=readSubject(req.params.subjectId); if(!course) return res.status(404).json({error:'Subject not found'});
  res.json({course});
});
app.get('/api/curriculum/:subjectId/placement', (req,res) => {
  const course=readSubject(req.params.subjectId); if(!course) return res.status(404).json({error:'Subject not found'});
  res.json({subject:{id:course.id,title:course.title},assessment:course.placement});
});
app.post('/api/curriculum/:subjectId/placement', auth('student'), (req,res) => {
  const id=req.params.subjectId, course=readSubject(id), answers=req.body?.answers;
  if(!course || !Array.isArray(answers) || answers.length!==10) return res.status(400).json({error:'پاسخ‌های آزمون تعیین سطح کامل نیستند.'});
  const keyBank=assessmentKeys[id]?.placement || {}; let score=0;
  for(const a of answers){ const key=keyBank[a?.questionId]; if(!key || !Number.isInteger(a.selectedIndex)||a.selectedIndex<0||a.selectedIndex>3) return res.status(400).json({error:'ساختار پاسخ آزمون معتبر نیست.'}); if(a.selectedIndex===key.correctIndex) score++; }
  const level=score>=8?'advanced':'beginner'; const at=nowIso();
  store.run('INSERT INTO subject_placements(user_id,subject_id,score,total,level,answers_json,completed_at) VALUES(?,?,?,?,?,?,?)',[req.user.user_id,id,score,10,level,JSON.stringify(answers),at]);
  const feedback=answers.map(a=>({questionId:a.questionId,correct:a.selectedIndex===keyBank[a.questionId].correctIndex,explanation:keyBank[a.questionId].explanation}));
  res.status(201).json({score,total:10,percent:score*10,recommendedLevel:level,feedback,completedAt:at});
});
app.get('/api/curriculum/:subjectId/placement/latest', auth('student'), (req,res) => {
  const row=store.query('SELECT score,total,level,completed_at FROM subject_placements WHERE user_id=? AND subject_id=? ORDER BY completed_at DESC LIMIT 1',[req.user.user_id,req.params.subjectId]);
  res.json({result:row||null});
});
app.get('/api/learning/curriculum/progress', auth('student'), (req,res) => {
  res.json({stages:store.all('SELECT subject_id,level,session_no,stage_id,completed,updated_at FROM curriculum_stage_progress WHERE user_id=? ORDER BY subject_id,level,session_no,stage_id',[req.user.user_id])});
});
app.put('/api/learning/curriculum/stage', auth('student'), (req,res) => {
  const {subject_id,level,session_no,stage_id}=req.body||{}; const course=readSubject(subject_id);
  if(!course || !['beginner','advanced'].includes(level) || !validInteger(session_no,1,level==='beginner'?10:20) || typeof stage_id!=='string') return res.status(400).json({error:'مرحلهٔ درسی معتبر نیست.'});
  const session=course[level].sessions.find(s=>s.number===session_no); if(!session || !session.stages.some(st=>st.id===stage_id)) return res.status(404).json({error:'مرحله در این جلسه وجود ندارد.'});
  const at=nowIso(); store.run('INSERT INTO curriculum_stage_progress(user_id,subject_id,level,session_no,stage_id,completed,updated_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(user_id,subject_id,level,session_no,stage_id) DO UPDATE SET completed=1,updated_at=excluded.updated_at',[req.user.user_id,subject_id,level,session_no,stage_id,1,at]);
  res.json({status:'saved',updated_at:at});
});
app.get('/api/curriculum/:subjectId/final-assessment', auth('student'), (req,res) => {
  const course=readSubject(req.params.subjectId); if(!course) return res.status(404).json({error:'Subject not found'});
  const done=store.query('SELECT COUNT(*) AS n FROM curriculum_stage_progress WHERE user_id=? AND subject_id=? AND level="advanced" AND completed=1',[req.user.user_id,req.params.subjectId])?.n||0;
  if(done<80) return res.status(403).json({error:'برای مشاهدهٔ آزمون نهایی باید همهٔ ۸۰ مرحلهٔ پیشرفته را تکمیل کنی.',completedStages:done,requiredStages:80});
  res.json({subject:{id:course.id,title:course.title},assessment:course.finalAssessment});
});
app.post('/api/curriculum/:subjectId/final-assessment', auth('student'), (req,res) => {
  const id=req.params.subjectId, course=readSubject(id), answers=req.body?.answers;
  if(!course || !Array.isArray(answers)||answers.length!==10) return res.status(400).json({error:'آزمون نهایی کامل نیست.'});
  const advancedDone=store.query('SELECT COUNT(*) AS n FROM curriculum_stage_progress WHERE user_id=? AND subject_id=? AND level="advanced" AND completed=1',[req.user.user_id,id])?.n||0;
  if(advancedDone<80) return res.status(403).json({error:'برای شرکت در آزمون نهایی باید همهٔ ۸۰ مرحلهٔ پیشرفته را تکمیل کنی.',completedStages:advancedDone,requiredStages:80});
  const keyBank=assessmentKeys[id]?.final||{}; let score=0;
  for(const a of answers){const key=keyBank[a?.questionId]; if(!key||!Number.isInteger(a.selectedIndex)||a.selectedIndex<0||a.selectedIndex>3)return res.status(400).json({error:'پاسخ آزمون نامعتبر است.'});if(a.selectedIndex===key.correctIndex)score++;}
  const percent=score*10, at=nowIso();
  store.run('INSERT INTO subject_final_assessments(user_id,subject_id,score,total,percent,submitted_at) VALUES(?,?,?,?,?,?)',[req.user.user_id,id,score,10,percent,at]);
  const feedback=answers.map(a=>({questionId:a.questionId,correct:a.selectedIndex===keyBank[a.questionId].correctIndex,explanation:keyBank[a.questionId].explanation}));
  res.status(201).json({score,total:10,percent,passed:percent>=80,feedback,submitted_at:at});
});
app.post('/api/certificates/:subjectId/issue', auth('student'), (req,res) => {
  const id=req.params.subjectId, course=readSubject(id); if(!course) return res.status(404).json({error:'Subject not found'});
  const existing=store.query('SELECT certificate_code,issued_at,score,signature FROM certificates WHERE user_id=? AND subject_id=?',[req.user.user_id,id]);
  if(existing) return res.json({certificate:{...existing,subject:course.title,holder:`${req.user.first_name||''} ${req.user.last_name||''}`.trim(),verificationUrl:`/api/certificates/verify/${existing.certificate_code}`}});
  const completed=store.query('SELECT COUNT(*) AS count FROM curriculum_stage_progress WHERE user_id=? AND subject_id=? AND level="advanced" AND completed=1',[req.user.user_id,id])?.count||0;
  const final=store.query('SELECT percent FROM subject_final_assessments WHERE user_id=? AND subject_id=? ORDER BY submitted_at DESC LIMIT 1',[req.user.user_id,id]);
  if(completed<80 || !final || final.percent<80) return res.status(403).json({error:'برای دریافت گواهی باید هر ۸۰ مرحلهٔ پیشرفته را تکمیل و حداقل ۸۰٪ آزمون نهایی را کسب کنی.',completedStages:completed,requiredStages:80,finalPercent:final?.percent||null});
  const code=`VA8-${new Date().getUTCFullYear()}-${crypto.randomBytes(6).toString('hex').toUpperCase()}`; const issued=nowIso();
  const payload=[code,req.user.user_id,id,issued,String(final.percent)].join('|');
  const secret=process.env.CERTIFICATE_SIGNING_SECRET;
  const signature=crypto.createHmac('sha256',secret).update(payload).digest('hex');
  store.run('INSERT INTO certificates(certificate_code,user_id,subject_id,issued_at,score,signature) VALUES(?,?,?,?,?,?)',[code,req.user.user_id,id,issued,final.percent,signature]);
  v12Award(req.user.user_id,100,'course_certificate:'+id);v12Badge(req.user.user_id,'course_finisher');
  audit(req.user.user_id,'certificate.issue',code);
  res.status(201).json({certificate:{certificate_code:code,issued_at:issued,score:final.percent,signature,subject:course.title,holder:`${req.user.first_name||''} ${req.user.last_name||''}`.trim(),verificationUrl:`/api/certificates/verify/${code}`}});
});
app.get('/api/certificates/verify/:code', (req,res) => {
  const row=store.query('SELECT c.certificate_code,c.user_id,c.subject_id,c.issued_at,c.score,c.signature,u.first_name,u.last_name FROM certificates c JOIN users u ON u.id=c.user_id WHERE c.certificate_code=?',[req.params.code]);
  if(!row)return res.status(404).json({valid:false,error:'Certificate not found'});
  const secret=process.env.CERTIFICATE_SIGNING_SECRET;
  const payload=[row.certificate_code,row.user_id,row.subject_id,row.issued_at,String(row.score)].join('|');
  const expected=crypto.createHmac('sha256',secret).update(payload).digest('hex');
  const expectedBytes=Buffer.from(expected,'hex'); const suppliedBytes=Buffer.from(row.signature||'','hex'); const valid=suppliedBytes.length===expectedBytes.length&&crypto.timingSafeEqual(expectedBytes,suppliedBytes);
  const course=readSubject(row.subject_id);
  res.json({valid,certificate:{code:row.certificate_code,subject:course?.title||row.subject_id,holder:`${row.first_name} ${row.last_name}`,issuedAt:row.issued_at,score:row.score,issuer:'V ACADEMY'}});
});
app.get('/api/certificates/my', auth('student'), (req,res)=>{
  const rows=store.all('SELECT certificate_code,subject_id,issued_at,score FROM certificates WHERE user_id=? ORDER BY issued_at DESC',[req.user.user_id]);
  res.json({certificates:rows.map(r=>({...r,subject:readSubject(r.subject_id)?.title||r.subject_id,verificationPath:`/api/certificates/verify/${r.certificate_code}`}))});
});
// Owner/admin course studio: drafts are versioned and only explicitly published content reaches learners.
app.get('/api/admin/curriculum', auth(['admin','instructor']), (req,res) => {
  if(!requirePermission(req,res,'content.edit'))return;
  const rows=store.all('SELECT subject_id,title,status,version,published_version,updated_at FROM curriculum_documents ORDER BY title');
  res.json({courses:rows});
});
app.get('/api/admin/curriculum/:subjectId', auth(['admin','instructor']), (req,res) => {
  if(!requirePermission(req,res,'content.edit'))return;
  const row=store.query('SELECT subject_id,title,status,content_json,published_version,version,updated_at FROM curriculum_documents WHERE subject_id=?',[req.params.subjectId]);
  if(!row)return res.status(404).json({error:'Course not found'});
  res.json({course:JSON.parse(row.content_json),status:row.status,version:row.version,publishedVersion:row.published_version,updatedAt:row.updated_at});
});
app.put('/api/admin/curriculum/:subjectId', auth(['admin','instructor']), (req,res) => {
  if(!requirePermission(req,res,'content.edit'))return;
  const id=req.params.subjectId, course=req.body?.course, check=validateCurriculumDocument(course,id);
  if(!check.valid)return res.status(400).json({error:'ساختار محتوای دوره معتبر نیست.',details:check.errors});
  const old=store.query('SELECT version FROM curriculum_documents WHERE subject_id=?',[id]);
  if(!old)return res.status(404).json({error:'Course not found'});
  const version=Number(old.version)+1,at=nowIso();
  store.run('UPDATE curriculum_documents SET title=?,status="draft",content_json=?,version=?,updated_at=?,updated_by=? WHERE subject_id=?',[course.title,JSON.stringify(course),version,at,req.user.user_id,id]);
  audit(req.user.user_id,'curriculum.save_draft',id);res.json({status:'draft_saved',version,updatedAt:at});
});
app.post('/api/admin/curriculum/:subjectId/publish', auth('admin'), (req,res) => {
  if(!requirePermission(req,res,'content.publish'))return;
  const id=req.params.subjectId,row=store.query('SELECT content_json,version FROM curriculum_documents WHERE subject_id=?',[id]);
  if(!row)return res.status(404).json({error:'Course not found'});
  let course;try{course=JSON.parse(row.content_json)}catch{return res.status(409).json({error:'Invalid stored JSON'});}
  const check=validateCurriculumDocument(course,id);if(!check.valid)return res.status(400).json({error:'Course validation failed',details:check.errors});
  const at=nowIso();store.run('UPDATE curriculum_documents SET status="published",published_content_json=content_json,published_version=version,updated_at=?,updated_by=? WHERE subject_id=?',[at,req.user.user_id,id]);
  audit(req.user.user_id,'curriculum.publish',id);res.json({status:'published',version:row.version,updatedAt:at});
});
// Student-facing global announcements. Unread state is per-account; content is broadcast to everyone.
app.get('/api/notifications', auth(), (req,res) => {
  const rows=store.all('SELECT a.id,a.title,a.body,a.severity,a.created_at,a.expires_at,CASE WHEN r.user_id IS NULL THEN 0 ELSE 1 END AS is_read FROM announcements a LEFT JOIN announcement_reads r ON r.announcement_id=a.id AND r.user_id=? WHERE a.published=1 AND (a.expires_at IS NULL OR a.expires_at>?) ORDER BY a.created_at DESC LIMIT 50',[req.user.user_id,nowIso()]);
  res.json({notifications:rows,unread:rows.filter(x=>!x.is_read).length,checkedAt:nowIso()});
});
app.post('/api/notifications/:id/read', auth(), (req,res) => {
  const id=Number(req.params.id); if(!Number.isInteger(id)||!store.query('SELECT id FROM announcements WHERE id=? AND published=1',[id]))return res.status(404).json({error:'اعلان پیدا نشد.'});
  store.run('INSERT INTO announcement_reads(announcement_id,user_id,read_at) VALUES(?,?,?) ON CONFLICT(announcement_id,user_id) DO UPDATE SET read_at=excluded.read_at',[id,req.user.user_id,nowIso()]); res.json({status:'read'});
});
// Privacy-conscious page analytics: no raw IP, name, email, or device identifier is stored.
app.post('/api/analytics/page-view', (req,res) => {
  const page=String(req.body?.page||'').trim().toLowerCase().replace(/[^a-z0-9/_-]/g,'').slice(0,100);
  const visitor=String(req.body?.visitor||'').trim().slice(0,100);
  if(!page || !/^[a-z0-9_-]{12,100}$/.test(visitor)) return res.status(400).json({error:'Invalid analytics event'});
  const visitorHash=crypto.createHash('sha256').update(visitor).digest('hex');
  const recent=store.query("SELECT id FROM page_views WHERE page_key=? AND visitor_hash=? AND created_at>? LIMIT 1",[page,visitorHash,new Date(Date.now()-30*60*1000).toISOString()]);
  if(!recent) store.run('INSERT INTO page_views(page_key,visitor_hash,created_at) VALUES(?,?,?)',[page,visitorHash,nowIso()]);
  res.status(202).json({accepted:true});
});

// Administrative control plane. All three designated partner owners share the same authority.
app.get('/api/admin/analytics/traffic', auth('admin'), (req,res) => {
  if(!requirePermission(req,res,'monitoring.view')) return;
  const days=Math.min(90,Math.max(7,Number(req.query.days)||30));
  const since=new Date(Date.now()-days*86400000).toISOString();
  const daily=store.all("SELECT substr(created_at,1,10) AS day,COUNT(*) AS views,COUNT(DISTINCT visitor_hash) AS visitors FROM page_views WHERE created_at>=? GROUP BY substr(created_at,1,10) ORDER BY day",[since]);
  const pages=store.all("SELECT page_key AS page,COUNT(*) AS views,COUNT(DISTINCT visitor_hash) AS visitors FROM page_views WHERE created_at>=? GROUP BY page_key ORDER BY views DESC LIMIT 15",[since]);
  const total=store.query('SELECT COUNT(*) AS n FROM page_views WHERE created_at>=?',[since])?.n||0;
  const unique=store.query('SELECT COUNT(DISTINCT visitor_hash) AS n FROM page_views WHERE created_at>=?',[since])?.n||0;
  const newUsers=store.query('SELECT COUNT(*) AS n FROM users WHERE created_at>=?',[since])?.n||0;
  res.json({days,totalViews:total,uniqueVisitors:unique,newUsers,daily,pages,generatedAt:nowIso(),historicalDataAvailableFrom:store.query('SELECT MIN(created_at) AS first FROM page_views')?.first||null});
});
app.get('/api/admin/users/:id/profile', auth('admin'), (req,res) => {
  if(!requirePermission(req,res,'users.view')) return;
  const id=Number(req.params.id); if(!Number.isInteger(id)||id<1) return res.status(400).json({error:'شناسه کاربر معتبر نیست.'});
  const u=store.query('SELECT id,name,username,first_name,last_name,email,email_verified,role,is_active,is_owner,created_at,last_login_at FROM users WHERE id=?',[id]);
  if(!u) return res.status(404).json({error:'کاربر پیدا نشد.'});
  const placements=store.query('SELECT COUNT(*) AS n,ROUND(AVG(CASE WHEN total>0 THEN score*100.0/total END),1) AS avg FROM subject_placements WHERE user_id=?',[id])||{n:0,avg:null};
  const finals=store.query('SELECT COUNT(*) AS n,ROUND(AVG(percent),1) AS avg FROM subject_final_assessments WHERE user_id=?',[id])||{n:0,avg:null};
  const stages=store.query('SELECT COUNT(*) AS n FROM curriculum_stage_progress WHERE user_id=? AND completed=1',[id])?.n||0;
  const certs=store.query('SELECT COUNT(*) AS n FROM certificates WHERE user_id=?',[id])?.n||0;
  const recent=store.all('SELECT subject_id,level,session_no,stage_id,completed,updated_at FROM curriculum_stage_progress WHERE user_id=? ORDER BY updated_at DESC LIMIT 12',[id]);
  const sessions=store.query('SELECT COUNT(*) AS n,MAX(last_seen_at) AS last_seen FROM sessions WHERE user_id=?',[id])||{n:0,last_seen:null};
  res.json({user:u,learning:{placementAttempts:placements.n,placementAverage:placements.avg,finalAttempts:finals.n,finalAverage:finals.avg,completedStages:stages,certificates:certs},sessions,recentProgress:recent});
});

app.get('/api/admin/overview', auth('admin'), (req,res) => {
  if(!requirePermission(req,res,'monitoring.view'))return;
  const onlineCutoff=Date.now()-90000;
  const total=store.query('SELECT COUNT(*) AS n FROM users WHERE role!="owner"')?.n||0;
  const candidates=store.all('SELECT id,user_id,expires_at,last_seen_at FROM sessions WHERE revoked_at IS NULL AND expires_at>?',[nowIso()]);
  const online=new Set(candidates.filter(s=>(liveSeen.get(Number(s.id))||Date.parse(s.last_seen_at)||0)>=onlineCutoff).map(s=>s.user_id)).size;
  const announcements=store.query('SELECT COUNT(*) AS n FROM announcements WHERE published=1')?.n||0;
  res.json({totalUsers:total,onlineUsers:online,totalAccounts:store.query('SELECT COUNT(*) AS n FROM users')?.n||0,admins:store.query('SELECT COUNT(*) AS n FROM users WHERE role IN ("admin","owner")')?.n||0,announcements,serverTime:nowIso(),refreshSeconds:30});
});
app.get('/api/admin/monitoring', auth('admin'), (req,res) => {
  if(!requirePermission(req,res,'monitoring.view'))return;
  const cutoff=Date.now()-90000;
  const sessions=store.all('SELECT s.id,s.user_id,s.created_at,s.last_seen_at,s.expires_at,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.revoked_at IS NULL AND s.expires_at>? AND u.is_owner=0 ORDER BY s.created_at DESC LIMIT 250',[nowIso()]).map(s=>{const seen=liveSeen.get(Number(s.id))||Date.parse(s.last_seen_at)||0;return {...s,last_seen_at:seen?new Date(seen).toISOString():null,online:seen>=cutoff};});
  res.json({sessions,onlineUsers:sessions.filter(s=>s.online).length,checkedAt:nowIso()});
});
app.get('/api/admin/users', auth('admin'), (req,res) => {
  if(!requirePermission(req,res,'users.view'))return;
  const search=String(req.query.search||'').trim().slice(0,120), limit=Math.min(250,Math.max(1,Number(req.query.limit)||150));
  const pattern=`%${search}%`;
  // The registry exposes account details useful to administrators, never password hashes or session tokens.
  const fields="u.id,u.name,u.username,u.first_name,u.last_name,COALESCE(NULLIF(TRIM(COALESCE(u.first_name,'') || ' ' || COALESCE(u.last_name,'')),''),u.name,u.username) AS display_name,u.email,u.email_verified,u.role,u.is_active,u.is_owner,u.created_at,u.last_login_at,u.permissions_json,(SELECT MAX(s.last_seen_at) FROM sessions s WHERE s.user_id=u.id AND s.revoked_at IS NULL) AS last_seen_at";
  const where='u.is_owner=0';
  const rows=search
    ? store.all(`SELECT ${fields} FROM users u WHERE ${where} AND (CAST(u.id AS TEXT) LIKE ? OR lower(COALESCE(u.username,'')) LIKE lower(?) OR lower(COALESCE(u.name,'')) LIKE lower(?) OR lower(COALESCE(u.email,'')) LIKE lower(?)) ORDER BY u.created_at DESC LIMIT ?`,[pattern,pattern,pattern,pattern,limit])
    : store.all(`SELECT ${fields} FROM users u WHERE ${where} ORDER BY u.created_at DESC LIMIT ?`,[limit]);
  const activeRows=store.all('SELECT id,user_id,last_seen_at FROM sessions WHERE revoked_at IS NULL'); const liveByUser=new Map(); for(const row of activeRows){const t=liveSeen.get(Number(row.id))||Date.parse(row.last_seen_at)||0;if(t>(liveByUser.get(row.user_id)||0))liveByUser.set(row.user_id,t)}
  res.json({users:rows.map(u=>({...u,last_seen_at:liveByUser.has(u.id)?new Date(liveByUser.get(u.id)).toISOString():u.last_seen_at,is_active:Number(u.is_active)===1,is_owner:Number(u.is_owner)===1,email_verified:Number(u.email_verified)===1,permissions:(()=>{try{return JSON.parse(u.permissions_json||'[]')}catch{return[]}})()})),total:rows.length});
});
app.get('/api/admin/partners', auth('admin'), (req,res) => {
  if(!requirePermission(req,res,'users.view'))return;
  const names=[...PARTNER_ADMIN_USERNAMES];
  const partners=names.map(username=>store.query('SELECT id,name,username,email,email_verified,created_at,last_login_at,is_active FROM users WHERE lower(username)=?',[username]))
    .map((row,index)=>row?({...row,email_verified:Number(row.email_verified)===1,is_active:Number(row.is_active)===1,registered:true}):({username:names[index],registered:false}));
  res.json({partners});
});
app.post('/api/admin/invites', auth('admin'), (req,res) => {
  if(!requirePermission(req,res,'users.invite'))return;
  const raw=security.token(); const at=nowIso(); const expires=new Date(Date.now()+7*86400000).toISOString();
  store.run('INSERT INTO invite_codes(code_hash,created_by,expires_at,created_at) VALUES(?,?,?,?)',[security.tokenHash(raw),req.user.user_id,expires,at]);
  audit(req.user.user_id,'invite.create',security.tokenHash(raw).slice(0,12));
  res.status(201).json({inviteCode:raw,expiresAt:expires,uses:1,message:'کد دعوت یک‌بارمصرف است؛ آن را فقط به کاربر موردنظر تحویل بده.'});
});
app.patch('/api/admin/users/:id/role', auth('admin'), (req,res) => {
  if(!requirePermission(req,res,'users.roles'))return;
  if(req.user.role!=='owner'&&Number(req.user.is_owner)!==1)return res.status(403).json({error:'فقط یکی از سه شریک مدیر می‌تواند نقش مدیر را اعطا یا لغو کند.'});
  const id=Number(req.params.id), role=req.body?.role;
  if(!Number.isInteger(id)||!['student','parent','instructor','admin'].includes(role))return res.status(400).json({error:'نقش انتخاب‌شده معتبر نیست.'});
  const target=store.query('SELECT id,is_owner FROM users WHERE id=?',[id]); if(!target||Number(target.is_owner)===1)return res.status(403).json({error:'حساب یکی از سه شریک مدیر قابل تغییر نیست.'});
  const defaultPerms=role==='admin'?['users.view','monitoring.view','announcements.view','content.edit']:role==='instructor'?['content.edit']:[];
  store.run('UPDATE users SET role=?,permissions_json=? WHERE id=?',[role,JSON.stringify(defaultPerms),id]);
  store.run('UPDATE sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL',[nowIso(),id]);
  audit(req.user.user_id,'user.role.update',String(id)); res.json({status:'updated',role,permissions:defaultPerms,sessionRevoked:true});
});
app.patch('/api/admin/users/:id/permissions', auth('admin'), (req,res) => {
  if(!requirePermission(req,res,'users.roles'))return;
  if(req.user.role!=='owner'&&Number(req.user.is_owner)!==1)return res.status(403).json({error:'فقط یکی از سه شریک مدیر می‌تواند اختیارات را تغییر دهد.'});
  const id=Number(req.params.id), perms=req.body?.permissions; const allowed=['users.view','users.invite','users.manage','users.roles','monitoring.view','announcements.view','announcement.broadcast','content.edit','content.publish','certificates.view'];
  const target=store.query('SELECT id,role,is_owner FROM users WHERE id=?',[id]);
  if(!target||Number(target.is_owner)===1||target.role!=='admin')return res.status(400).json({error:'هدف باید یک مدیر غیرمالک باشد.'});
  if(!Array.isArray(perms)||perms.length>allowed.length||perms.some(p=>!allowed.includes(p)))return res.status(400).json({error:'فهرست اختیارات معتبر نیست.'});
  store.run('UPDATE users SET permissions_json=? WHERE id=?',[JSON.stringify([...new Set(perms)]),id]); audit(req.user.user_id,'user.permissions.update',String(id));
  res.json({status:'updated',permissions:[...new Set(perms)]});
});
app.patch('/api/admin/users/:id/status', auth('admin'), (req,res) => {
  if(!requirePermission(req,res,'users.manage'))return;
  const id=Number(req.params.id), active=req.body?.active;
  const target=store.query('SELECT id,is_owner,role FROM users WHERE id=?',[id]);
  if(!target||Number(target.is_owner)===1||(req.user.role!=='owner'&&target.role==='admin')||typeof active!=='boolean')return res.status(400).json({error:'درخواست تغییر وضعیت معتبر نیست.'});
  store.run('UPDATE users SET is_active=? WHERE id=?',[active?1:0,id]);
  if(!active)store.run('UPDATE sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL',[nowIso(),id]);
  audit(req.user.user_id,'user.status.update',String(id)); res.json({status:'updated',active,sessionRevoked:!active});
});
app.post('/api/admin/users/:id/reset-device', auth('admin'), (req,res) => {
  if(!requirePermission(req,res,'users.manage'))return;
  const id=Number(req.params.id), target=store.query('SELECT id,is_owner,role FROM users WHERE id=?',[id]);
  if(!target||Number(target.is_owner)===1||(req.user.role!=='owner'&&target.role==='admin'))return res.status(403).json({error:'این حساب از این مسیر قابل بازنشانی نیست.'});
  const at=nowIso(); store.run('UPDATE users SET device_id=NULL WHERE id=?',[id]); store.run('UPDATE sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL',[at,id]); store.run('UPDATE trusted_devices_v2 SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL',[at,id]); audit(req.user.user_id,'user.device.reset',String(id)); res.json({status:'device_reset'});
});
app.post('/api/admin/users/:id/revoke-sessions', auth('admin'), (req,res) => {
  if(!requirePermission(req,res,'users.manage'))return;
  const id=Number(req.params.id), target=store.query('SELECT id,is_owner,role FROM users WHERE id=?',[id]);
  if(!target||Number(target.is_owner)===1||(req.user.role!=='owner'&&target.role==='admin'))return res.status(403).json({error:'نشست این حساب از این مسیر قابل لغو نیست.'});
  const at=nowIso(); store.run('UPDATE sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL',[at,id]); store.run('UPDATE trusted_devices_v2 SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL',[at,id]); audit(req.user.user_id,'user.sessions.revoke',String(id)); res.json({status:'revoked'});
});
app.get('/api/admin/announcements', auth('admin'), (req,res) => {if(!hasPermission(req.user,'announcements.view')&&!hasPermission(req.user,'announcement.broadcast'))return res.status(403).json({error:'این دسترسی برای حساب شما فعال نیست.'});res.json({announcements:store.all('SELECT id,title,body,severity,created_at,expires_at,published,created_by FROM announcements ORDER BY created_at DESC LIMIT 100')});});
app.post('/api/admin/announcements', auth('admin'), (req,res) => {
  if(!requirePermission(req,res,'announcement.broadcast'))return;
  const {title,body,severity='info',expires_at=null}=req.body||{};
  if(typeof title!=='string'||title.trim().length<3||title.trim().length>120||typeof body!=='string'||body.trim().length<5||body.trim().length>5000||!['info','success','warning','urgent'].includes(severity))return res.status(400).json({error:'عنوان یا متن اعلان معتبر نیست.'});
  if(expires_at!==null&&(typeof expires_at!=='string'||Number.isNaN(Date.parse(expires_at))))return res.status(400).json({error:'زمان انقضا معتبر نیست.'});
  const at=nowIso(); store.run('INSERT INTO announcements(title,body,severity,created_by,created_at,expires_at,published) VALUES(?,?,?,?,?,?,1)',[title.trim(),body.trim(),severity,req.user.user_id,at,expires_at]);
  const id=store.query('SELECT last_insert_rowid() AS id')?.id||0; audit(req.user.user_id,'announcement.broadcast',String(id));
  res.status(201).json({status:'published',id,recipients:store.query('SELECT COUNT(*) AS n FROM users WHERE is_active=1')?.n||0,created_at:at});
});
app.delete('/api/admin/announcements/:id', auth('admin'), (req,res) => {
  if(!requirePermission(req,res,'announcement.broadcast'))return;
  const id=Number(req.params.id); if(!Number.isInteger(id))return res.status(400).json({error:'شناسه معتبر نیست.'});
  store.run('UPDATE announcements SET published=0 WHERE id=?',[id]); audit(req.user.user_id,'announcement.unpublish',String(id)); res.json({status:'unpublished'});
});
app.get('/api/admin/certificates', auth('admin'), (req,res) => {
  if(!requirePermission(req,res,'certificates.view'))return;
  const rows=store.all('SELECT c.certificate_code,c.subject_id,c.issued_at,c.score,c.user_id FROM certificates c ORDER BY c.issued_at DESC LIMIT 250');
  res.json({certificates:rows.map(c=>({...c,subject:readSubject(c.subject_id)?.title||c.subject_id,holder:`کاربر #${c.user_id}`,verifyPath:`/api/certificates/verify/${c.certificate_code}`}))});
});
app.get('/api/admin/audit', auth('admin'), (req,res) => {if(!requirePermission(req,res,'monitoring.view'))return;res.json({events:store.all('SELECT a.id,a.action,a.target,a.created_at,u.username,u.name FROM admin_audit a LEFT JOIN users u ON u.id=a.user_id ORDER BY a.created_at DESC LIMIT 200')});});

// V12: connected competition, motivation, classroom, family reporting and study profile APIs.
function v12Award(userId, points, reason) {
  const amount = Math.max(0, Math.min(500, Number(points) || 0));
  if (!amount) return;
  store.run('INSERT INTO v12_xp_events(user_id,points,reason,created_at) VALUES(?,?,?,?)', [userId, amount, reason, nowIso()]);
}
function v12Badge(userId, key) {
  const allowed = new Set(['first_quiz','streak_3','study_5h','course_finisher','team_player','perfect_score']);
  if (!allowed.has(key)) return;
  store.run('INSERT OR IGNORE INTO v12_badges(user_id,badge_key,earned_at) VALUES(?,?,?)', [userId, key, nowIso()]);
}
function v12Teacher(req) { return ['owner','admin','instructor'].includes(req.user.role) || Number(req.user.is_owner) === 1; }
function v12Today() { return new Date().toISOString().slice(0,10); }
function v12Questions(raw) {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 30) return null;
  const out=[];
  for (const q of raw) {
    if (!q || typeof q.prompt !== 'string' || q.prompt.trim().length < 4 || q.prompt.length > 500 || !Array.isArray(q.options) || q.options.length < 2 || q.options.length > 6 || q.options.some(x=>typeof x!=='string'||x.length>180) || !validInteger(q.answer,0,q.options.length-1)) return null;
    out.push({prompt:q.prompt.trim(),options:q.options.map(x=>x.trim()),answer:q.answer,explanation:typeof q.explanation==='string'?q.explanation.slice(0,800):''});
  }
  return out;
}
app.get('/api/v12/overview', auth(), (req,res) => {
  const uid=req.user.user_id, since=new Date(Date.now()-7*86400000).toISOString();
  const xp=store.query('SELECT COALESCE(SUM(points),0) AS total FROM v12_xp_events WHERE user_id=?',[uid])?.total||0;
  const weekly=store.query('SELECT COALESCE(SUM(points),0) AS total FROM v12_xp_events WHERE user_id=? AND created_at>=?',[uid,since])?.total||0;
  const study=store.query('SELECT COALESCE(SUM(duration_minutes),0) AS minutes,COUNT(*) AS sessions FROM v12_study_sessions WHERE user_id=?',[uid])||{minutes:0,sessions:0};
  const quizzes=store.query('SELECT COUNT(*) AS n,COALESCE(AVG(CASE WHEN total>0 THEN score*100.0/total END),0) AS avg FROM v11_question_attempts WHERE user_id=?',[uid])||{n:0,avg:0};
  const badges=store.all('SELECT badge_key,earned_at FROM v12_badges WHERE user_id=? ORDER BY earned_at DESC',[uid]);
  const rank=store.query('SELECT COUNT(*)+1 AS rank FROM (SELECT user_id,SUM(points) AS xp FROM v12_xp_events WHERE created_at>=? GROUP BY user_id HAVING xp>(SELECT COALESCE(SUM(points),0) FROM v12_xp_events WHERE user_id=? AND created_at>=?))',[since,uid,since])?.rank||1;
  res.json({profile:{xp:Number(xp),weekly_xp:Number(weekly),weekly_rank:Number(rank),league:Number(weekly)>=1000?'professional':Number(weekly)>=500?'gold':Number(weekly)>=150?'silver':'bronze',study_minutes:Number(study.minutes),study_sessions:Number(study.sessions),quiz_count:Number(quizzes.n),average_score:Math.round(Number(quizzes.avg)),badges},missions:[]});
});
app.get('/api/v12/leaderboard', auth(), (req,res)=>{
  const since=new Date(Date.now()-7*86400000).toISOString();
  const rows=store.all(`SELECT u.id,u.username,u.first_name,u.last_name,COALESCE(SUM(x.points),0) AS xp FROM users u JOIN v12_xp_events x ON x.user_id=u.id WHERE x.created_at>=? AND u.is_active=1 GROUP BY u.id ORDER BY xp DESC LIMIT 50`,[since]);
  res.json({period:'weekly',leaders:rows.map((r,i)=>({rank:i+1,user_id:r.id,username:r.username,name:[r.first_name,r.last_name].filter(Boolean).join(' ')||r.username,xp:Number(r.xp),is_me:Number(r.id)===Number(req.user.user_id)}))});
});
app.get('/api/v12/missions', auth('student'), (req,res)=>{
  const date=v12Today(), uid=req.user.user_id;
  const defs=[{key:'study20',title:'۲۰ دقیقه مطالعه',description:'حداقل ۲۰ دقیقه مطالعه ثبت کن.',points:30,done:Number(store.query('SELECT COALESCE(SUM(duration_minutes),0) AS n FROM v12_study_sessions WHERE user_id=? AND substr(started_at,1,10)=?',[uid,date])?.n||0)>=20},{key:'quiz1',title:'یک آزمون کامل',description:'امروز یک آزمون از بانک سؤال پاسخ بده.',points:35,done:Number(store.query('SELECT COUNT(*) AS n FROM v11_question_attempts WHERE user_id=? AND substr(submitted_at,1,10)=?',[uid,date])?.n||0)>0},{key:'flash5',title:'مرور پنج فلش‌کارت',description:'پنج کارت را مرور کن.',points:25,done:Number(store.query('SELECT COUNT(*) AS n FROM v11_flashcards WHERE user_id=? AND last_rating IS NOT NULL AND substr(updated_at,1,10)=?',[uid,date])?.n||0)>=5}];
  const claims=store.all('SELECT mission_key FROM v12_mission_claims WHERE user_id=? AND mission_date=?',[uid,date]);
  res.json({date,missions:defs.map(d=>({...d,claimed:claims.some(c=>c.mission_key===d.key)}))});
});
app.post('/api/v12/missions/:key/claim', auth('student'), (req,res)=>{
  const defs={study20:{points:30,sql:'SELECT COALESCE(SUM(duration_minutes),0) AS n FROM v12_study_sessions WHERE user_id=? AND substr(started_at,1,10)=?',min:20},quiz1:{points:35,sql:'SELECT COUNT(*) AS n FROM v11_question_attempts WHERE user_id=? AND substr(submitted_at,1,10)=?',min:1},flash5:{points:25,sql:'SELECT COUNT(*) AS n FROM v11_flashcards WHERE user_id=? AND last_rating IS NOT NULL AND substr(updated_at,1,10)=?',min:5}};
  const def=defs[req.params.key]; if(!def)return res.status(404).json({error:'ماموریت پیدا نشد.'}); const date=v12Today(),uid=req.user.user_id;
  if(Number(store.query(def.sql,[uid,date])?.n||0)<def.min)return res.status(409).json({error:'شرط این مأموریت هنوز تکمیل نشده است.'});
  if(store.query('SELECT mission_key FROM v12_mission_claims WHERE user_id=? AND mission_date=? AND mission_key=?',[uid,date,req.params.key]))return res.status(409).json({error:'پاداش این مأموریت قبلاً دریافت شده است.'});
  store.run('INSERT INTO v12_mission_claims(user_id,mission_date,mission_key,completed_at) VALUES(?,?,?,?)',[uid,date,req.params.key,nowIso()]);v12Award(uid,def.points,'daily_mission:'+req.params.key);res.json({status:'claimed',points:def.points});
});
app.post('/api/v12/study-sessions', auth('student'), (req,res)=>{
  const minutes=Number(req.body?.duration_minutes), subject=typeof req.body?.subject_id==='string'?req.body.subject_id.slice(0,80):null;
  if(!validInteger(minutes,1,240))return res.status(400).json({error:'مدت مطالعه باید بین ۱ تا ۲۴۰ دقیقه باشد.'});
  const ended=nowIso(),started=new Date(Date.now()-minutes*60000).toISOString();store.run('INSERT INTO v12_study_sessions(user_id,subject_id,duration_minutes,started_at,ended_at) VALUES(?,?,?,?,?)',[req.user.user_id,subject,minutes,started,ended]);
  v12Award(req.user.user_id,Math.min(40,Math.ceil(minutes/5)*2),'study_session');
  const total=store.query('SELECT COALESCE(SUM(duration_minutes),0) AS n FROM v12_study_sessions WHERE user_id=?',[req.user.user_id])?.n||0;if(total>=300)v12Badge(req.user.user_id,'study_5h');const days=store.query('SELECT COUNT(DISTINCT substr(started_at,1,10)) AS n FROM v12_study_sessions WHERE user_id=? AND started_at>=?',[req.user.user_id,new Date(Date.now()-3*86400000).toISOString()])?.n||0;if(days>=3)v12Badge(req.user.user_id,'streak_3');res.status(201).json({status:'recorded',minutes,total_minutes:Number(total)});
});
app.post('/api/v12/competitions', auth(['admin','instructor']), (req,res)=>{
  const {title,description='',starts_at,ends_at,questions}=req.body||{};const qs=v12Questions(questions),start=Date.parse(starts_at),end=Date.parse(ends_at);
  if(!v12Teacher(req)||typeof title!=='string'||title.trim().length<4||title.length>120||typeof description!=='string'||description.length>1000||!qs||!Number.isFinite(start)||!Number.isFinite(end)||end<=start||end-start>86400000)return res.status(400).json({error:'اطلاعات مسابقه معتبر نیست؛ زمان پایان باید بعد از شروع و حداکثر ۲۴ ساعت بعد باشد.'});
  store.run('INSERT INTO v12_competitions(title,description,starts_at,ends_at,questions_json,created_by,created_at) VALUES(?,?,?,?,?,?,?)',[title.trim(),description.trim(),new Date(start).toISOString(),new Date(end).toISOString(),JSON.stringify(qs),req.user.user_id,nowIso()]);res.status(201).json({id:store.query('SELECT last_insert_rowid() AS id')?.id,status:'scheduled'});
});
app.get('/api/v12/competitions', auth(), (req,res)=>{
  const rows=store.all('SELECT c.id,c.title,c.description,c.starts_at,c.ends_at,c.status,c.created_by,u.username AS creator,(SELECT COUNT(*) FROM v12_competition_entries e WHERE e.competition_id=c.id) AS participants FROM v12_competitions c JOIN users u ON u.id=c.created_by WHERE c.status!="cancelled" ORDER BY c.starts_at DESC LIMIT 50');
  res.json({competitions:rows.map(c=>({...c,joined:!!store.query('SELECT id FROM v12_competition_entries WHERE competition_id=? AND user_id=?',[c.id,req.user.user_id]),submitted:!!store.query('SELECT id FROM v12_competition_entries WHERE competition_id=? AND user_id=? AND submitted_at IS NOT NULL',[c.id,req.user.user_id])}))});
});
app.post('/api/v12/competitions/:id/join', auth('student'), (req,res)=>{
  const c=store.query('SELECT id,starts_at,ends_at,status FROM v12_competitions WHERE id=?',[Number(req.params.id)]);if(!c||c.status==='cancelled'||Date.now()>Date.parse(c.ends_at))return res.status(404).json({error:'مسابقه در دسترس نیست.'});
  try{store.run('INSERT INTO v12_competition_entries(competition_id,user_id,joined_at) VALUES(?,?,?)',[c.id,req.user.user_id,nowIso()]);}catch{return res.status(409).json({error:'قبلاً به این مسابقه پیوسته‌ای.'});}res.json({status:'joined'});
});
app.get('/api/v12/competitions/:id/questions', auth('student'), (req,res)=>{
  const c=store.query('SELECT id,title,starts_at,ends_at,questions_json FROM v12_competitions WHERE id=?',[Number(req.params.id)]);if(!c)return res.status(404).json({error:'مسابقه پیدا نشد.'});const entry=store.query('SELECT submitted_at FROM v12_competition_entries WHERE competition_id=? AND user_id=?',[c.id,req.user.user_id]);if(!entry)return res.status(403).json({error:'ابتدا باید عضو مسابقه شوی.'});if(Date.now()<Date.parse(c.starts_at)||Date.now()>Date.parse(c.ends_at))return res.status(409).json({error:'زمان پاسخ‌گویی این مسابقه نیست.'});if(entry.submitted_at)return res.status(409).json({error:'پاسخ این مسابقه قبلاً ثبت شده است.'});const qs=JSON.parse(c.questions_json);res.json({competition:{id:c.id,title:c.title,ends_at:c.ends_at},questions:qs.map((q,i)=>({id:i,prompt:q.prompt,options:q.options}))});
});
app.post('/api/v12/competitions/:id/submit', auth('student'), (req,res)=>{
  const c=store.query('SELECT id,ends_at,questions_json FROM v12_competitions WHERE id=?',[Number(req.params.id)]),entry=c&&store.query('SELECT id,submitted_at FROM v12_competition_entries WHERE competition_id=? AND user_id=?',[c.id,req.user.user_id]);if(!c||!entry)return res.status(404).json({error:'عضویت مسابقه پیدا نشد.'});if(entry.submitted_at)return res.status(409).json({error:'پاسخ قبلاً ثبت شده است.'});if(Date.now()>Date.parse(c.ends_at))return res.status(409).json({error:'مهلت مسابقه تمام شده است.'});
  const qs=JSON.parse(c.questions_json),answers=req.body?.answers;if(!Array.isArray(answers)||answers.length!==qs.length||answers.some((a,i)=>!validInteger(a,0,qs[i].options.length-1)))return res.status(400).json({error:'پاسخ‌ها معتبر نیستند.'});const score=answers.reduce((n,a,i)=>n+(a===qs[i].answer?1:0),0);store.run('UPDATE v12_competition_entries SET answers_json=?,score=?,submitted_at=? WHERE id=?',[JSON.stringify(answers),score,nowIso(),entry.id]);v12Award(req.user.user_id,score*15,'competition:'+c.id);if(score===qs.length)v12Badge(req.user.user_id,'perfect_score');res.json({score,total:qs.length,percent:Math.round(score/qs.length*100)});
});
app.get('/api/v12/competitions/:id/results', auth(), (req,res)=>{const c=store.query('SELECT id,ends_at FROM v12_competitions WHERE id=?',[Number(req.params.id)]);if(!c)return res.status(404).json({error:'مسابقه پیدا نشد.'});if(Date.now()<Date.parse(c.ends_at))return res.status(409).json({error:'نتایج پس از پایان مسابقه منتشر می‌شود.'});res.json({results:store.all('SELECT e.score,e.submitted_at,u.username,u.first_name,u.last_name FROM v12_competition_entries e JOIN users u ON u.id=e.user_id WHERE e.competition_id=? AND e.submitted_at IS NOT NULL ORDER BY e.score DESC,e.submitted_at ASC',[c.id]).map((r,i)=>({...r,rank:i+1,name:[r.first_name,r.last_name].filter(Boolean).join(' ')||r.username}))});});
app.post('/api/v12/parent-code', auth('student'), (req,res)=>{const code=crypto.randomBytes(8).toString('hex').toUpperCase(),hash=crypto.createHash('sha256').update(code).digest('hex'),expires=new Date(Date.now()+24*3600000).toISOString();store.run('DELETE FROM v12_parent_codes WHERE user_id=?',[req.user.user_id]);store.run('INSERT INTO v12_parent_codes(user_id,code_hash,expires_at) VALUES(?,?,?)',[req.user.user_id,hash,expires]);res.json({code,expires_at:expires});});
app.post('/api/v12/parent-link', auth(), (req,res)=>{const code=typeof req.body?.code==='string'?req.body.code.trim().toUpperCase():'';if(!/^[A-F0-9]{16}$/.test(code))return res.status(400).json({error:'کد اتصال معتبر نیست.'});const row=store.query('SELECT user_id,expires_at FROM v12_parent_codes WHERE code_hash=?',[crypto.createHash('sha256').update(code).digest('hex')]);if(!row||Date.now()>Date.parse(row.expires_at)||Number(row.user_id)===Number(req.user.user_id))return res.status(404).json({error:'کد نامعتبر یا منقضی شده است.'});store.run('INSERT OR IGNORE INTO v12_parent_links(parent_user_id,student_user_id,created_at) VALUES(?,?,?)',[req.user.user_id,row.user_id,nowIso()]);store.run('DELETE FROM v12_parent_codes WHERE user_id=?',[row.user_id]);res.json({status:'linked'});});
app.get('/api/v12/parent/children', auth(), (req,res)=>{const children=store.all('SELECT u.id,u.username,u.first_name,u.last_name,l.created_at AS linked_at FROM v12_parent_links l JOIN users u ON u.id=l.student_user_id WHERE l.parent_user_id=?',[req.user.user_id]);res.json({children:children.map(c=>({...c,report:store.query('SELECT COALESCE(SUM(duration_minutes),0) AS study_minutes FROM v12_study_sessions WHERE user_id=?',[c.id]),quizzes:store.query('SELECT COUNT(*) AS count,COALESCE(AVG(score*100.0/NULLIF(total,0)),0) AS average FROM v11_question_attempts WHERE user_id=?',[c.id]),xp:store.query('SELECT COALESCE(SUM(points),0) AS total FROM v12_xp_events WHERE user_id=?',[c.id])}))});});
app.get('/api/v12/classrooms', auth(), (req,res)=>{if(v12Teacher(req)){return res.json({classrooms:store.all('SELECT c.*, (SELECT COUNT(*) FROM v12_classroom_members m WHERE m.classroom_id=c.id) AS students FROM v12_classrooms c WHERE c.teacher_id=? ORDER BY c.created_at DESC',[req.user.user_id])});}res.json({classrooms:store.all('SELECT c.id,c.title,c.join_code,c.created_at,u.username AS teacher FROM v12_classroom_members m JOIN v12_classrooms c ON c.id=m.classroom_id JOIN users u ON u.id=c.teacher_id WHERE m.user_id=?',[req.user.user_id])});});
app.post('/api/v12/classrooms', auth(['admin','instructor']), (req,res)=>{const title=typeof req.body?.title==='string'?req.body.title.trim():'';if(!v12Teacher(req)||title.length<3||title.length>100)return res.status(400).json({error:'نام کلاس معتبر نیست.'});const code=crypto.randomBytes(4).toString('hex').toUpperCase();store.run('INSERT INTO v12_classrooms(teacher_id,title,join_code,created_at) VALUES(?,?,?,?)',[req.user.user_id,title,code,nowIso()]);res.status(201).json({id:store.query('SELECT last_insert_rowid() AS id')?.id,join_code:code});});
app.post('/api/v12/classrooms/join', auth('student'), (req,res)=>{const code=typeof req.body?.join_code==='string'?req.body.join_code.trim().toUpperCase():'';const c=store.query('SELECT id FROM v12_classrooms WHERE join_code=?',[code]);if(!c)return res.status(404).json({error:'کد کلاس پیدا نشد.'});store.run('INSERT OR IGNORE INTO v12_classroom_members(classroom_id,user_id,joined_at) VALUES(?,?,?)',[c.id,req.user.user_id,nowIso()]);v12Badge(req.user.user_id,'team_player');v12Award(req.user.user_id,10,'classroom_join');res.json({status:'joined'});});
app.post('/api/v12/classrooms/:id/assignments', auth(['admin','instructor']), (req,res)=>{const id=Number(req.params.id),c=store.query('SELECT id FROM v12_classrooms WHERE id=? AND teacher_id=?',[id,req.user.user_id]);const title=typeof req.body?.title==='string'?req.body.title.trim():'';const desc=typeof req.body?.description==='string'?req.body.description.trim():'';const due=req.body?.due_at||null;if(!c)return res.status(404).json({error:'کلاس متعلق به شما نیست.'});if(title.length<3||title.length>120||desc.length>4000||(due&&Number.isNaN(Date.parse(due))))return res.status(400).json({error:'مشخصات تکلیف معتبر نیست.'});store.run('INSERT INTO v12_assignments(classroom_id,teacher_id,title,description,due_at,created_at) VALUES(?,?,?,?,?,?)',[id,req.user.user_id,title,desc,due,nowIso()]);res.status(201).json({id:store.query('SELECT last_insert_rowid() AS id')?.id});});
app.get('/api/v12/assignments', auth(), (req,res)=>{if(v12Teacher(req)){return res.json({assignments:store.all('SELECT a.*,c.title AS classroom,(SELECT COUNT(*) FROM v12_submissions s WHERE s.assignment_id=a.id) AS submissions FROM v12_assignments a JOIN v12_classrooms c ON c.id=a.classroom_id WHERE a.teacher_id=? ORDER BY a.created_at DESC',[req.user.user_id])});}res.json({assignments:store.all('SELECT a.id,a.title,a.description,a.due_at,a.created_at,c.title AS classroom,s.submitted_at,s.answer FROM v12_classroom_members m JOIN v12_assignments a ON a.classroom_id=m.classroom_id JOIN v12_classrooms c ON c.id=a.classroom_id LEFT JOIN v12_submissions s ON s.assignment_id=a.id AND s.user_id=m.user_id WHERE m.user_id=? ORDER BY a.created_at DESC',[req.user.user_id])});});
app.post('/api/v12/assignments/:id/submit', auth('student'), (req,res)=>{const id=Number(req.params.id),a=store.query('SELECT a.id,a.due_at FROM v12_assignments a JOIN v12_classroom_members m ON m.classroom_id=a.classroom_id WHERE a.id=? AND m.user_id=?',[id,req.user.user_id]);const answer=typeof req.body?.answer==='string'?req.body.answer.trim():'';if(!a)return res.status(404).json({error:'تکلیف برای حساب شما پیدا نشد.'});if(a.due_at&&Date.now()>Date.parse(a.due_at))return res.status(409).json({error:'مهلت ارسال تکلیف تمام شده است.'});if(answer.length<2||answer.length>10000)return res.status(400).json({error:'پاسخ باید بین ۲ تا ۱۰۰۰۰ نویسه باشد.'});const prior=store.query('SELECT id FROM v12_submissions WHERE assignment_id=? AND user_id=?',[id,req.user.user_id]);store.run('INSERT INTO v12_submissions(assignment_id,user_id,answer,submitted_at) VALUES(?,?,?,?) ON CONFLICT(assignment_id,user_id) DO UPDATE SET answer=excluded.answer,submitted_at=excluded.submitted_at',[id,req.user.user_id,answer,nowIso()]);if(!prior)v12Award(req.user.user_id,20,'assignment_submission:'+id);res.json({status:'submitted'});});
app.get('/api/v12/teacher/classrooms/:id/submissions', auth(['admin','instructor']), (req,res)=>{const id=Number(req.params.id);if(!store.query('SELECT id FROM v12_classrooms WHERE id=? AND teacher_id=?',[id,req.user.user_id]))return res.status(404).json({error:'کلاس پیدا نشد.'});res.json({submissions:store.all('SELECT s.id,s.answer,s.submitted_at,u.username,u.first_name,u.last_name,a.title AS assignment FROM v12_submissions s JOIN users u ON u.id=s.user_id JOIN v12_assignments a ON a.id=s.assignment_id WHERE a.classroom_id=? ORDER BY s.submitted_at DESC',[id])});});
app.get('/api/v12/admin/summary', auth('admin'), (req,res)=>{if(!requirePermission(req,res,'monitoring.view'))return;res.json({users:store.query('SELECT COUNT(*) AS total FROM users WHERE is_active=1')?.total||0,competitions:store.query('SELECT COUNT(*) AS total FROM v12_competitions')?.total||0,classrooms:store.query('SELECT COUNT(*) AS total FROM v12_classrooms')?.total||0,assignments:store.query('SELECT COUNT(*) AS total FROM v12_assignments')?.total||0,study_minutes:store.query('SELECT COALESCE(SUM(duration_minutes),0) AS total FROM v12_study_sessions')?.total||0,certificates:store.query('SELECT COUNT(*) AS total FROM certificates')?.total||0});});


app.use((req, res) => res.status(404).json({ error: 'Route not found' }));
app.use((err, req, res, next) => {
  if (err instanceof SyntaxError && err.status === 400) return res.status(400).json({ error: 'Malformed JSON' });
  console.error('Unhandled API error:', err.message); return res.status(500).json({ error: 'Internal server error' });
});

async function boot() {
  if (!process.env.ADMIN_USERNAME || !process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSWORD.length < 16 || !process.env.CERTIFICATE_SIGNING_SECRET || process.env.CERTIFICATE_SIGNING_SECRET.length < 32) {
    console.error('Startup blocked: set ADMIN_USERNAME=ahmad_fallah, a unique ADMIN_PASSWORD (16+ characters), and CERTIFICATE_SIGNING_SECRET (32+ characters) in the private server environment.'); process.exit(1); return;
  }
  store = await init(dataDir);
  console.log(`[V ACADEMY Storage] SQLite file: ${path.join(dataDir, 'vacademy.sqlite')}`);
  if ((process.env.RENDER_SERVICE_ID || process.env.RENDER) && !process.env.DATA_DIR) console.warn('[V ACADEMY Storage] DATA_DIR is not set. On Render, confirm the database directory is the existing Persistent Disk mount path before relying on persistence.');
  curriculumCatalog = JSON.parse(fs.readFileSync(curriculumCatalogFile,'utf8'));
  assessmentKeys = JSON.parse(fs.readFileSync(assessmentKeyFile,'utf8'));
  for (const subject of curriculumCatalog.subjects) {
    if (!store.query('SELECT subject_id FROM curriculum_documents WHERE subject_id=?',[subject.id])) {
      const raw=fs.readFileSync(path.join(curriculumRoot,'courses',`${subject.id}.json`),'utf8');
      const course=JSON.parse(raw); const check=validateCurriculumDocument(course,subject.id);
      if(!check.valid) throw new Error(`Curriculum seed ${subject.id} invalid: ${check.errors.join('; ')}`);
      store.run('INSERT INTO curriculum_documents(subject_id,title,status,content_json,published_content_json,version,published_version,updated_at) VALUES(?,?,?,?,?,?,?,?)',[subject.id,course.title,'published',raw,raw,1,1,nowIso()]);
    }
  }
  const adminName = security.normalizeUsername(process.env.ADMIN_USERNAME);
  const adminEmail = security.normalizeEmail(process.env.ADMIN_EMAIL);
  if (process.env.ADMIN_EMAIL && !security.validEmail(adminEmail)) throw new Error('ADMIN_EMAIL must be a valid email address for one-time-code login.');
  if (adminEmail && store.query('SELECT id FROM users WHERE lower(email)=? AND lower(username)<>?', [adminEmail, adminName])) throw new Error('ADMIN_EMAIL is already assigned to another account.');
  if (adminName !== 'ahmad_fallah' || !security.validUsername(adminName)) throw new Error('The V ACADEMY primary owner username is fixed to ahmad_fallah.');
  const legacyOwners=store.all('SELECT id,username FROM users WHERE is_owner=1 OR role="owner"');
  for (const legacy of legacyOwners) {
    const legacyUsername=security.normalizeUsername(legacy.username);
    if (!PARTNER_ADMIN_USERNAMES.has(legacyUsername)) store.run('UPDATE users SET role="student",is_owner=0,permissions_json="[]" WHERE id=?',[legacy.id]);
  }
  let owner = store.query('SELECT id FROM users WHERE lower(username)=? AND (is_owner=1 OR role="owner")',[adminName]);
  const existing = store.query('SELECT id FROM users WHERE lower(username)=?', [adminName]);
  if (!owner && existing) {
    store.run("UPDATE users SET role='owner',is_owner=1,password_hash=?,is_active=1,first_name=COALESCE(first_name,'مدیر'),last_name=COALESCE(last_name,'اصلی'),name=COALESCE(name,'مدیر اصلی V ACADEMY'),permissions_json=?,email=COALESCE(email,?) WHERE id=?", [bcrypt.hashSync(process.env.ADMIN_PASSWORD,12),'["*"]',adminEmail || null,existing.id]);
    owner = {id:existing.id};
    console.log('Existing owner account was secured and promoted.');
  } else if (!owner) {
    const at=nowIso(); const hash=bcrypt.hashSync(process.env.ADMIN_PASSWORD,12);
    store.run('INSERT INTO users(name,phone,password_hash,role,created_at,username,first_name,last_name,is_owner,is_active,permissions_json,email,email_verified) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)', ['مدیر اصلی V ACADEMY',`owner:${adminName}`,hash,'owner',at,adminName,'مدیر','اصلی',1,1,'["*"]',adminEmail || null,0]);
    console.log('Primary owner account created from private environment variables.');
  } else console.log('Primary owner already exists; bootstrap credentials are not applied again. Use the password-change endpoint to rotate credentials.');
  if (owner && adminEmail) store.run('UPDATE users SET email=COALESCE(email,?) WHERE id=?', [adminEmail, owner.id]);
  // Apply the same immutable partner role to existing verified accounts. This is additive:
  // passwords, email addresses, sessions, learning records and the persistent disk are untouched.
  for (const partnerUsername of PARTNER_ADMIN_USERNAMES) {
    const partner = store.query('SELECT id FROM users WHERE lower(username)=?', [partnerUsername]);
    if (partner) {
      store.run("UPDATE users SET role='owner',is_owner=1,is_active=1,permissions_json=? WHERE id=?", ['["*"]', partner.id]);
      console.log(`[V ACADEMY Admin] Equal partner administrator enabled: ${partnerUsername}`);
    }
  }
  const courseExists = store.query('SELECT course_id FROM course_documents WHERE course_id=?', ['ai-foundations']);
  if (!courseExists) {
    const raw = fs.readFileSync(courseFile, 'utf8'); const course = JSON.parse(raw); const check = validateCourse(course);
    if (!check.valid) throw new Error(`Bundled course validation failed: ${check.errors.join('; ')}`);
    store.run('INSERT INTO course_documents(course_id,title,status,content_json,version,updated_at,published_content_json,published_version) VALUES(?,?,?,?,?,?,?,?)', ['ai-foundations', course.title, 'published', JSON.stringify(course), 1, nowIso(), JSON.stringify(course), 1]);
  }
  if (!store.query('SELECT slug FROM categories WHERE slug=?', ['ai-foundations'])) store.run('INSERT INTO categories(slug,title,created_at) VALUES(?,?,?)', ['ai-foundations','AI Foundations',nowIso()]);
  app.listen(PORT, () => console.log(`V ACADEMY API v14.4 listening on ${PORT}`));
}
boot().catch(err => { console.error('API boot failed:', err.message); process.exit(1); });
