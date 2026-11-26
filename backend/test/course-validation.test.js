'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { validateCourse } = require('../src/course-validation');
const coursePath = path.resolve(__dirname, '..', '..', 'content', 'ai-foundations', 'course.json');
const loadCourse = () => JSON.parse(fs.readFileSync(coursePath, 'utf8'));

test('bundled AI Foundations course contains 10 lessons and 30 stages', () => {
  const course = loadCourse();
  const result = validateCourse(course);
  assert.equal(result.valid, true, result.errors.join('\n'));
  assert.equal(course.lessons.length, 10);
  assert.equal(course.lessons.reduce((sum, lesson) => sum + lesson.stages.length, 0), 30);
  assert.equal(result.total, 82);
});

test('every lesson has exactly two activities and three stages', () => {
  const course = loadCourse();
  for (const lesson of course.lessons) {
    assert.equal(lesson.stages.length, 3, lesson.id);
    assert.equal(lesson.activities.length, 2, lesson.id);
  }
});

test('validator rejects a lesson with a missing stage', () => {
  const course = loadCourse();
  course.lessons[0].stages.pop();
  const result = validateCourse(course);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some(error => error.includes('exactly 3 stages')));
});

test('validator rejects a wrong total duration', () => {
  const course = loadCourse();
  course.lessons[0].minutes += 1;
  const result = validateCourse(course);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some(error => error.includes('Total course duration')));
});

test('validator rejects multiple correct answers in a placement question', () => {
  const course = loadCourse();
  course.placement[0].options[1][2] = true;
  const result = validateCourse(course);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some(error => error.includes('exactly one correct option')));
});


test('offline browser course copy matches canonical JSON content', () => {
  const source = loadCourse();
  const scriptPath = path.resolve(__dirname, '..', '..', 'content', 'course-data.js');
  const script = fs.readFileSync(scriptPath, 'utf8');
  const match = script.match(/window\.VA_COURSE\s*=\s*([\s\S]+);\s*$/);
  assert.ok(match, 'course-data.js must assign window.VA_COURSE');
  assert.deepEqual(JSON.parse(match[1]), source);
});

test('course contains substantive explanatory text across all 30 stages', () => {
  const course = loadCourse();
  const characterCount = course.lessons.reduce((sum, lesson) => sum + lesson.stages.reduce((stageSum, stage) => stageSum + stage.sections.reduce((sectionSum, section) => sectionSum + section.text.length, 0), 0), 0);
  assert.ok(characterCount > 15000, `Expected substantial lesson text, got ${characterCount} characters`);
});

test('validator handles malformed lesson entries without throwing', () => {
  const course = loadCourse();
  course.lessons[0] = null;
  const result = validateCourse(course);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some(error => error.includes('must be an object')));
});


test("every lesson's Understand stage contains a valid concept diagram", () => {
  const course = structuredClone(loadCourse());
  for (const lesson of course.lessons) {
    const stage = lesson.stages.find(item => item.id === 'understand');
    assert.ok(stage.visual && ['flow', 'cards', 'network'].includes(stage.visual.type));
    assert.ok(stage.visual.nodes.length >= 2 && stage.visual.nodes.length <= 5);
  }
  assert.equal(validateCourse(course).valid, true);
});

test('validator rejects a missing or malformed concept diagram', () => {
  const course = structuredClone(loadCourse());
  course.lessons[0].stages.find(item => item.id === 'understand').visual.nodes = [];
  const result = validateCourse(course);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some(error => error.includes('concept diagram')));
});


test('validator rejects stage durations that do not match the lesson time', () => {
  const course = loadCourse();
  course.lessons[0].stages[0].minutes += 1;
  const result = validateCourse(course);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some(error => error.includes('stage durations')));
});

test('validator rejects a stage sequence that is not Discover, Understand, Apply', () => {
  const course = loadCourse();
  [course.lessons[0].stages[0], course.lessons[0].stages[1]] = [course.lessons[0].stages[1], course.lessons[0].stages[0]];
  const result = validateCourse(course);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some(error => error.includes('stage order')));
});
