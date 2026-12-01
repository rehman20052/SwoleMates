import { estimateCalories, type ActivityDetails } from "./activity-log";
import { calculateMacroPlan, plannedCardio } from "./macro-calculator";
import type { SavedNutritionPlan } from "./nutrition-plan-storage";

type ActivityLog = { id: string; date: string; durationMinutes?: number; activity?: ActivityDetails };

/** Monday–Sunday, using calendar date keys rather than UTC timestamps (including DST weeks). */
export function activityWeek(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  const start = new Date(y, m - 1, d, 12);
  start.setDate(start.getDate() - (start.getDay() + 6) % 7);
  const end = new Date(start); end.setDate(end.getDate() + 6);
  const key = (day: Date) => `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
  return { start: key(start), end: key(end) };
}

/** Pure projection of synced inputs. Never persist adjusted goals: replaying a sync must not compound them.
 * Each usable log replaces one predicted session; unmatched predictions remain (rest days aren't failures).
 * Extra sessions add to the weekly budget. Unknown calories/time don't consume a prediction.
 */
export function fuelActivityPlan(plan: SavedNutritionPlan, logs: readonly ActivityLog[], date: string, today: string) {
  const week = activityWeek(date);
  const profile = plan.profile;
  const planned = profile ? plannedCardio(profile) : { sessions: 0, perSession: 0, weeklyCalories: 0 };
  let loggedCalories = 0, sessions = 0, estimatedSessions = 0, missingSessions = 0;
  const seen = new Set<string>();
  for (const log of logs) {
    if (seen.has(log.id) || !log.activity || log.date < week.start || log.date > week.end || log.date > today) continue;
    seen.add(log.id);
    const recorded = log.activity.calories;
    const valid = recorded !== undefined && Number.isFinite(recorded) && recorded >= 0 && recorded <= 10000;
    const calories = valid ? recorded : profile ? estimateCalories(log.activity, log.durationMinutes ?? 0, profile.weightLb) : null;
    if (calories === null || calories === undefined) { missingSessions++; continue; }
    loggedCalories += calories; sessions++;
    if (!valid || log.activity.caloriesSource !== "manual") estimatedSessions++;
  }
  const remainingPredicted = Math.max(0, planned.sessions - sessions) * planned.perSession;
  const weeklyDifference = loggedCalories + remainingPredicted - planned.weeklyCalories;
  const enabled = !!profile && plan.goalSource === "estimated";
  const calculated = enabled ? calculateMacroPlan(profile, weeklyDifference / 7) : null;
  const goals = calculated ? { calorieGoal: calculated.calories, proteinGoal: calculated.protein, carbGoal: calculated.carbs, fatGoal: calculated.fat } : plan.goals;
  return { goals, enabled, week, sessions, estimatedSessions, missingSessions, loggedCalories: Math.round(loggedCalories),
    plannedCalories: Math.round(planned.weeklyCalories), remainingPredicted: Math.round(remainingPredicted),
    dailyAdjustment: goals.calorieGoal - plan.goals.calorieGoal, baseGoals: plan.goals };
}
