import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs } from './helpers/load-ts.mjs';
const { fuelActivityPlan, activityWeek } = loadTs('src/lib/fuel-activity.ts');
const { goalsFromProfile } = loadTs('src/lib/nutrition-plan-storage.ts');
const { plannedCardio, calculateMacroPlan } = loadTs('src/lib/macro-calculator.ts');
const profile = { sex: 'Male', age: 28, weightLb: 180, heightIn: 70, goal: 'maintain',
  steps: '4to7', strengthDays: 3, cardioSessions: 3, cardioLength: '20to30', bodyFat: null,
  targetWeightLb: null, targetWeeks: null, weighIns: [], plannedWeeklyLb: 0, calorieAdjustment: 0, calibratedThrough: null };
const plan = { profile, goals: goalsFromProfile(profile), goalSource: 'estimated' };
const today = '2026-11-21';
const log = (id, calories, extra = {}) => ({ id, date: today, durationMinutes: 25,
  activity: { type: 'Cycling', calories, caloriesSource: 'manual' }, ...extra });
const result = (logs, p = plan, date = today) => fuelActivityPlan(p, logs, date, today);
const plain = value => JSON.parse(JSON.stringify(value));

test('no logs and rest days preserve the original plan; weeks use local calendar days', () => {
  assert.deepEqual(plain(result([]).goals), plain(plan.goals));
  assert.equal(result([]).dailyAdjustment, 0);
  assert.deepEqual(plain(activityWeek('2026-11-01')), { start: '2026-10-26', end: '2026-11-01' });
  assert.deepEqual(plain(activityWeek('2026-11-02')), { start: '2026-11-02', end: '2026-11-08' });
});

test('planned sessions are replaced rather than added twice, including multiple sessions on one day', () => {
  const per = plannedCardio(profile).perSession;
  const equal = result([log('a', per), log('b', per)]);
  assert.equal(equal.dailyAdjustment, 0);
  assert.equal(equal.sessions, 2);
  assert.equal(equal.remainingPredicted, Math.round(per));
  const extra = result(['a', 'b', 'c', 'd'].map(id => log(id, per)));
  const expected = calculateMacroPlan(profile, per / 7);
  assert.equal(extra.goals.calorieGoal, expected.calories);
  assert.equal(extra.remainingPredicted, 0);
  assert.ok(extra.dailyAdjustment > 0);
  assert.equal(extra.goals.proteinGoal, plan.goals.proteinGoal);
  assert.equal(extra.goals.fatGoal, plan.goals.fatGoal);
  assert.equal(extra.goals.calorieGoal, extra.goals.proteinGoal * 4 + extra.goals.carbGoal * 4 + extra.goals.fatGoal * 9);
});

test('edits, deletion, repeats and another device snapshot cannot compound adjustments', () => {
  const initial = result([log('a', 200)]);
  const edited = result([log('a', 500)]);
  assert.ok(edited.goals.calorieGoal > initial.goals.calorieGoal);
  assert.deepEqual(plain(result(JSON.parse(JSON.stringify([log('a', 500)])))) , plain(edited));
  assert.equal(result([log('a', 500), log('a', 500)]).sessions, 1);
  assert.equal(result([]).dailyAdjustment, 0);
  assert.equal(result([log('a', 200)]).dailyAdjustment, initial.dailyAdjustment);
});

test('manual plans and missing profiles keep their saved goals', () => {
  const manual = { ...plan, goalSource: 'manual', goals: { calorieGoal: 2100, proteinGoal: 150, carbGoal: 240, fatGoal: 60 } };
  assert.deepEqual(plain(result([log('a', 800)], manual).goals), manual.goals);
  assert.equal(result([log('a', 800)], manual).enabled, false);
  assert.deepEqual(plain(result([log('a', 800)], { ...manual, profile: null }).goals), manual.goals);
});

test('zero is explicit, missing calories use duration; unusable, future and outside-week logs are excluded', () => {
  assert.equal(result([log('zero', 0)]).loggedCalories, 0);
  assert.equal(result([log('zero', 0)]).sessions, 1);
  const estimated = result([log('estimate', undefined)]);
  assert.ok(estimated.loggedCalories > 0); assert.equal(estimated.estimatedSessions, 1);
  const missing = result([log('missing', undefined, { durationMinutes: undefined })]);
  assert.equal(missing.sessions, 0); assert.equal(missing.missingSessions, 1); assert.equal(missing.dailyAdjustment, 0);
  const ignored = result([log('future', 500, { date: '2026-11-22' }), log('old', 500, { date: '2026-11-15' }),
    { id: 'lift', date: today, durationMinutes: 60 }]);
  assert.equal(ignored.sessions, 0); assert.equal(ignored.dailyAdjustment, 0);
  assert.equal(result([log('old', 500, { date: '2026-11-15' })], plan, '2026-11-15').sessions, 1);
});

test('unplanned activity adds once and low targets retain existing calorie floor', () => {
  const p = { ...profile, cardioSessions: 0, cardioLength: null };
  const noCardio = { profile: p, goals: goalsFromProfile(p), goalSource: 'estimated' };
  assert.equal(result([log('a', 700)], noCardio).goals.calorieGoal, calculateMacroPlan(p, 100).calories);
  const low = { ...profile, goal: 'lose', calorieAdjustment: -2000 };
  const lowPlan = { profile: low, goals: goalsFromProfile(low), goalSource: 'estimated' };
  assert.equal(result([log('zero', 0)], lowPlan).goals.calorieGoal, lowPlan.goals.calorieGoal);
});
