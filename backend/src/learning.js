'use strict';
// Transparent, deterministic educational recommendation rules; this is not a trained AI model.
function recommend(progress = [], lessons = []) {
  const done = new Set(progress.filter(p => p.completed).map(p => p.lesson_slug));
  const attempted = new Map(progress.map(p => [p.lesson_slug, Number(p.attempts || 0)]));
  const ordered = [...lessons];
  const next = ordered.find(l => !done.has(l.slug));
  if (!next) return { action: 'review', reason: 'All published lessons are marked complete. Review key concepts or revisit activities.', lesson: null, signals: { completed: done.size, total: ordered.length } };
  const prior = ordered.filter(l => done.has(l.slug));
  const struggling = prior.find(l => (attempted.get(l.slug) || 0) >= 3);
  return { action: struggling ? 'review-and-continue' : 'continue', reason: struggling ? `Multiple attempts recorded for ${struggling.title}; consider reviewing it before advancing.` : 'Continue with the next unfinished published lesson.', lesson: { slug: next.slug, title: next.title }, signals: { completed: done.size, total: ordered.length, attemptsForNext: attempted.get(next.slug) || 0, reviewSlug: struggling?.slug || null } };
}
function recommendAdaptive({ mastery = [], stages = [], placement = null, lessons = [] } = {}) {
  const weak = [...mastery].filter(x => Number(x.score) < 55).sort((a,b) => Number(a.score) - Number(b.score));
  if (weak.length) return { action: 'review-concept', concept: weak[0].concept_id, score: Number(weak[0].score), reason: 'A concept mastery score is below the configured review threshold.', next: null };
  const done = new Set(stages.filter(x => Number(x.completed) === 1 || x.completed === true).map(x => `${x.lesson_id}:${x.stage_id}`));
  for (const lesson of lessons) {
    for (const stage of (lesson.stages || [])) {
      if (!done.has(`${lesson.id}:${stage.id}`)) return { action: 'continue-stage', lesson: { id: lesson.id, title: lesson.title }, stage: { id: stage.id, title: stage.title }, reason: 'Continue with the next unfinished learning stage.', placementLevel: placement?.level || null };
    }
  }
  return { action: 'review-or-project', lesson: null, stage: null, reason: 'All course stages are marked complete. Review selected concepts or continue to the final project.' };
}
module.exports = { recommend, recommendAdaptive };
