'use strict';
const ID = /^[a-z0-9][a-z0-9._-]{1,79}$/;

function hasExactlyOneCorrectOption(options) {
  return Array.isArray(options) && options.filter(option => Array.isArray(option) && option[2] === true).length === 1;
}

function validateCourse(course) {
  const errors = [];
  if (!course || typeof course !== 'object' || Array.isArray(course)) {
    return { valid: false, errors: ['Course must be an object.'] };
  }
  if (course.id !== 'ai-foundations') errors.push('Course id must be ai-foundations.');
  if (course.estimatedMinutes !== 82) errors.push('Course estimatedMinutes must be 82.');
  if (typeof course.title !== 'string' || course.title.trim().length < 3 || course.title.length > 180) {
    errors.push('Course title is invalid.');
  }
  if (!Array.isArray(course.lessons) || course.lessons.length !== 10) {
    errors.push('Course must contain exactly 10 lessons.');
  }

  const lessonIds = new Set();
  let total = 0;
  for (const [i, lesson] of (course.lessons || []).entries()) {
    let stageTotal = 0;
    if (!lesson || typeof lesson !== 'object' || Array.isArray(lesson)) {
      errors.push(`Lesson ${i + 1}: must be an object.`);
      continue;
    }
    if (typeof lesson.id !== 'string' || !ID.test(lesson.id)) errors.push(`Lesson ${i + 1}: invalid id.`);
    if (lessonIds.has(lesson.id)) errors.push(`Lesson ${i + 1}: duplicate id.`);
    lessonIds.add(lesson.id);
    if (typeof lesson.title !== 'string' || lesson.title.trim().length < 3 || lesson.title.length > 160) {
      errors.push(`Lesson ${i + 1}: invalid title.`);
    }
    if (!Number.isInteger(lesson.minutes) || lesson.minutes < 5 || lesson.minutes > 20) {
      errors.push(`Lesson ${i + 1}: invalid duration.`);
    } else {
      total += lesson.minutes;
    }
    if (!Array.isArray(lesson.stages) || lesson.stages.length !== 3) {
      errors.push(`Lesson ${i + 1}: must contain exactly 3 stages.`);
    }
    for (const [j, stage] of (lesson.stages || []).entries()) {
      if (!stage || typeof stage !== 'object' || Array.isArray(stage)) {
        errors.push(`Lesson ${i + 1}, stage ${j + 1}: must be an object.`);
        continue;
      }
      if (!ID.test(stage.id || '') || typeof stage.title !== 'string' || !Array.isArray(stage.sections) || stage.sections.length < 1) {
        errors.push(`Lesson ${i + 1}, stage ${j + 1}: incomplete stage.`);
      }
      if (!Number.isInteger(stage.minutes) || stage.minutes < 1 || stage.minutes > 10) {
        errors.push(`Lesson ${i + 1}, stage ${j + 1}: invalid duration.`);
      } else {
        stageTotal += stage.minutes;
      }
      const expectedStageIds = ['discover', 'understand', 'apply'];
      if (stage.id !== expectedStageIds[j]) errors.push(`Lesson ${i + 1}: stage order must be Discover, Understand, Apply.`);
      for (const section of (stage.sections || [])) {
        if (!section || typeof section.title !== 'string' || typeof section.text !== 'string' || section.text.length < 20 || section.text.length > 6000) {
          errors.push(`Lesson ${i + 1}, stage ${j + 1}: invalid content block.`);
        }
      }
      if (stage.id === 'understand') {
        const visual = stage.visual;
        if (!visual || !['flow', 'cards', 'network'].includes(visual.type) ||
            typeof visual.title !== 'string' || visual.title.trim().length < 4 || visual.title.length > 160 ||
            !Array.isArray(visual.nodes) || visual.nodes.length < 2 || visual.nodes.length > 5 ||
            visual.nodes.some(node => typeof node !== 'string' || !node.trim() || node.length > 120) ||
            (visual.caption !== undefined && (typeof visual.caption !== 'string' || visual.caption.length > 500))) {
          errors.push(`Lesson ${i + 1}, stage ${j + 1}: invalid or missing concept diagram.`);
        }
      }
    }
    if (Number.isInteger(lesson.minutes) && stageTotal !== lesson.minutes) {
      errors.push(`Lesson ${i + 1}: stage durations (${stageTotal}) must sum to lesson duration (${lesson.minutes}).`);
    }
    if (!Array.isArray(lesson.activities) || lesson.activities.length !== 2) {
      errors.push(`Lesson ${i + 1}: must contain exactly 2 activities.`);
    }
    for (const [j, activity] of (lesson.activities || []).entries()) {
      if (!activity || typeof activity !== 'object' || Array.isArray(activity)) {
        errors.push(`Lesson ${i + 1}, activity ${j + 1}: must be an object.`);
        continue;
      }
      if (!ID.test(activity.id || '') || typeof activity.title !== 'string' || typeof activity.prompt !== 'string' || !ID.test(activity.concept || '')) {
        errors.push(`Lesson ${i + 1}, activity ${j + 1}: invalid activity metadata.`);
      }
      if (['mcq', 'scenario'].includes(activity.type) && !hasExactlyOneCorrectOption(activity.options)) {
        errors.push(`Lesson ${i + 1}, activity ${j + 1}: exactly one correct option is required.`);
      }
      if (!['mcq', 'scenario', 'threshold', 'metrics', 'neuron', 'prompt', 'project'].includes(activity.type)) {
        errors.push(`Lesson ${i + 1}, activity ${j + 1}: unsupported type.`);
      }
    }
  }
  if (total !== 82) errors.push(`Total course duration must be 82 minutes; got ${total}.`);

  if (!Array.isArray(course.placement) || course.placement.length !== 8) errors.push('Placement test must contain 8 questions.');
  if (!Array.isArray(course.finalAssessment) || course.finalAssessment.length !== 10) errors.push('Final assessment must contain 10 questions.');
  if (!Array.isArray(course.glossary) || course.glossary.length < 10) errors.push('Glossary must contain at least 10 terms.');

  for (const [name, items] of [['placement', course.placement || []], ['finalAssessment', course.finalAssessment || []]]) {
    for (const [i, question] of items.entries()) {
      if (!question || typeof question !== 'object' || Array.isArray(question)) {
        errors.push(`${name} question ${i + 1}: must be an object.`);
        continue;
      }
      if (!ID.test(question.id || '') || !ID.test(question.concept || '')) {
        errors.push(`${name} question ${i + 1}: invalid question id or concept.`);
      }
      if (!hasExactlyOneCorrectOption(question.options)) {
        errors.push(`${name} question ${i + 1}: exactly one correct option is required.`);
      }
    }
  }

  if (Buffer.byteLength(JSON.stringify(course), 'utf8') > 1_500_000) errors.push('Course content is too large.');
  return { valid: errors.length === 0, errors, total };
}

module.exports = { validateCourse };
