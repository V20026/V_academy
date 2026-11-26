'use strict';
const test=require('node:test');const assert=require('node:assert/strict');const s=require('../src/security');
test('slug accepts safe identifier and rejects traversal',()=>{assert.equal(s.validSlug('ai-basics_01'),true);assert.equal(s.validSlug('../secret'),false);assert.equal(s.validSlug('a'.repeat(81)),false);});
test('category names reject traversal and bad types',()=>{assert.equal(s.validName('AI basics'),true);assert.equal(s.validName('../x'),false);assert.equal(s.validName(''),false);});
test('token shape and hashing',()=>{const t=s.token();assert.equal(s.validToken(t),true);assert.equal(s.tokenHash(t).length,64);assert.notEqual(s.tokenHash(t),t);assert.equal(s.validToken('short'),false);});
test('phone normalization and validation',()=>{assert.equal(s.normalizePhone('+98 (912) 123-4567'),'+989121234567');assert.equal(s.validPhone('09121234567'),true);assert.equal(s.validPhone('abc'),false);});
test('password and markdown length validation',()=>{assert.equal(s.validPassword('abcdefghij'),true);assert.equal(s.validPassword('short'),false);assert.equal(s.safeMarkdown('lesson text'),true);assert.equal(s.safeMarkdown('x'.repeat(100001)),false);});

test('role checks support least-privilege role sets',()=>{assert.equal(s.roleAllowed('admin','admin'),true);assert.equal(s.roleAllowed(['admin','instructor'],'instructor'),true);assert.equal(s.roleAllowed(['admin','instructor'],'student'),false);assert.equal(s.roleAllowed('admin','instructor'),false);});
