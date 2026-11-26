'use strict';
const crypto = require('node:crypto');
const SLUG_RE = /^[a-z0-9][a-z0-9_-]{0,79}$/;
const NAME_RE = /^[\p{L}\p{N} _.-]{1,80}$/u;
const TOKEN_RE = /^[A-Za-z0-9_-]{40,100}$/;
function token(){ return crypto.randomBytes(32).toString('base64url'); }
function tokenHash(value){ return crypto.createHash('sha256').update(String(value)).digest('hex'); }
function validSlug(value){ return typeof value === 'string' && SLUG_RE.test(value); }
function validName(value){ return typeof value === 'string' && NAME_RE.test(value.trim()) && !value.includes('..'); }
function validToken(value){ return typeof value === 'string' && TOKEN_RE.test(value); }
function normalizePhone(value){ return typeof value === 'string' ? value.replace(/[\s()-]/g,'') : ''; }
function validPhone(value){ return /^\+?[0-9]{8,16}$/.test(normalizePhone(value)); }
function validPassword(value){ return typeof value === 'string' && value.length >= 10 && value.length <= 128; }
function safeMarkdown(value){ return typeof value === 'string' && value.length <= 100000; }
function roleAllowed(required, actual){ if (!required) return true; const allowed = Array.isArray(required) ? required : [required]; return allowed.includes(actual); }
module.exports={token,tokenHash,validSlug,validName,validToken,normalizePhone,validPhone,validPassword,safeMarkdown,roleAllowed};
