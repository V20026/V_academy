'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');

test('site entry directs first-time visitors to the simple signup page', () => {
  const index = read('index.html');
  assert.match(index, /signup\.html/);
});

test('signup asks only for a display name and does not request contact details', () => {
  const signup = read('signup.html');
  assert.match(signup, /id="displayName"/);
  assert.doesNotMatch(signup, /type="(?:email|tel)"/i);
  assert.match(signup, /https:\/\/t\.me\/V_academy_TL/);
  assert.doesNotMatch(signup, /حریم خصوصی و وضعیت ذخیره|وضعیت ذخیره‌سازی/);
});

test('at least ten distinct learner-facing pages are supplied', () => {
  const required = ['signup.html','home.html','dashboard.html','courses.html','course.html','classroom.html','activities.html','progress.html','glossary.html','profile.html','about.html','help.html'];
  for (const file of required) assert.ok(fs.existsSync(path.join(root, file)), `${file} missing`);
});

test('all standard portal pages include a direct homepage path and Telegram channel', () => {
  const pages = ['home.html','dashboard.html','courses.html','course.html','classroom.html','activities.html','progress.html','glossary.html','profile.html','about.html','help.html'];
  for (const file of pages) {
    const html = read(file);
    assert.match(html, /href="home\.html"/i, `${file} has no home link`);
    assert.match(html, /https:\/\/t\.me\/V_academy_TL/, `${file} has no Telegram link`);
    assert.match(html, /تمامی حقوق مادی و معنوی/, `${file} has no rights notice`);
  }
});

test('the public homepage no longer loads the old large reference image', () => {
  const html = read('home.html');
  assert.doesNotMatch(html, /hero-reference|hero-reference\.jpg|v-academy-home-reference/);
  assert.match(html, /va-core-cube/);
});

test('classroom preserves original course engine and adds optional Persian typewriter', () => {
  const js = read('learning.js');
  assert.match(js, /animateStageText\(\)/);
  assert.match(js, /نمایش کامل متن/);
  assert.match(js, /کشف/);
  assert.match(js, /فهم عمیق/);
  assert.match(js, /کاربرد و تمرین/);
});

test('new visual tokens are white and sky blue rather than the old dark palette', () => {
  const css = read('portal.css');
  assert.match(css, /--va-bg:#f5faff/);
  assert.match(css, /--va-sky:#55b9f3/);
  assert.match(css, /va-core-cube/);
});


test('classroom routes glossary and progress to their own separate documents', () => {
  const classroom = read('classroom.html');
  assert.match(classroom, /href="glossary\.html"/);
  assert.match(classroom, /href="progress\.html"/);
  assert.match(classroom, /href="home\.html"/);
});
