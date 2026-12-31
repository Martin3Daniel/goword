// streakEngine.js — Deterministic habit enforcement & 2× catch-up engine.
// Pure functions: no db imports, all inputs passed in, timezone-explicit.
//
// Rules (from the GoWord Architectural Blueprint):
//  R1. Completing all assigned chapters before local midnight → current_streak + 1.
//  R2. If yesterday's required target remains incomplete after local midnight,
//      today's obligation becomes 2 × daily_goal_count (required_multiplier = 2).
//  R3. Completing the full 2× requirement on a catch-up day preserves and
//      advances the streak (+1).
//  R4. Failing to complete the 2× requirement resets current_streak to 0 on the
//      next rollover (and the new day returns to baseline 1×).

import { advancePlan } from './bible.js';

const dateKeyFormatterCache = new Map();

/** Local calendar date ('YYYY-MM-DD') of an instant inside a timezone. */
export function localDateKey(date, timeZone) {
  const tz = timeZone || 'UTC';
  let fmt = dateKeyFormatterCache.get(tz);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
    dateKeyFormatterCache.set(tz, fmt);
  }
  return fmt.format(date instanceof Date ? date : new Date(date));
}

/** Add n days to a 'YYYY-MM-DD' key (UTC calendar math on the key itself). */
export function addDays(dateKey, n) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

export function logsForDay(logs, userId, dateKey) {
  return logs.filter(l => l.user_id === userId && l.target_date === dateKey);
}

/** Day complete = it has assignments and every one is completed. */
export function isDayComplete(logs, userId, dateKey) {
  const dayLogs = logsForDay(logs, userId, dateKey);
  return dayLogs.length > 0 && dayLogs.every(l => l.status === 'completed');
}

/** Multiplier in force on a given (assigned) day: 1, 2, or null if unassigned. */
export function dayMultiplier(logs, userId, dateKey) {
  const dayLogs = logsForDay(logs, userId, dateKey);
  if (dayLogs.length === 0) return null;
  return Math.max(...dayLogs.map(l => l.required_multiplier || 1));
}

/**
 * Walk forward from the last assigned day to `today`, applying R2/R4 for each
 * unopened day. Deterministic for multi-day gaps: the chain of missed normal
 * days → 2× catch-up day → failed catch-up → reset is simulated day by day.
 *
 * @returns {{ streak:number, multiplier:number, isCatchUp:boolean, streakWasReset:boolean }}
 */
export function evaluateDay({ user, logs, today }) {
  const userId = user.id;
  const userLogs = logs.filter(l => l.user_id === userId);
  const assignedDays = [...new Set(userLogs.map(l => l.target_date))].sort();
  const lastAssigned = assignedDays.length ? assignedDays[assignedDays.length - 1] : null;

  let streak = user.current_streak || 0;
  let multiplier = 1;
  let streakWasReset = false;

  if (lastAssigned && lastAssigned < today) {
    let prevComplete = isDayComplete(userLogs, userId, lastAssigned);
    let prevMultiplier = dayMultiplier(userLogs, userId, lastAssigned) || 1;
    let d = addDays(lastAssigned, 1);
    while (d <= today) {
      if (!prevComplete) {
        if (prevMultiplier === 2) {
          streak = 0;            // R4: failed catch-up resets the streak
          streakWasReset = true;
          multiplier = 1;        // new day returns to baseline
        } else {
          multiplier = 2;        // R2: missed normal day → 2× obligation
        }
      } else {
        multiplier = 1;
      }
      prevComplete = false;       // every simulated day was left unopened
      prevMultiplier = multiplier;
      d = addDays(d, 1);
    }
  } else if (lastAssigned === today) {
    multiplier = dayMultiplier(userLogs, userId, today) || 1;
  }

  return { streak, multiplier, isCatchUp: multiplier === 2, streakWasReset };
}

/**
 * Idempotent daily bootstrap: reconcile the streak for rollovers that happened
 * while the app was closed, then ensure today's chapter assignments exist.
 * Returns the (possibly updated) user and any newly created log records.
 */
export function ensureToday({ user, logs, today }) {
  const evaluation = evaluateDay({ user, logs, today });

  let updatedUser = { ...user };
  if (evaluation.streak !== (user.current_streak || 0)) {
    updatedUser.current_streak = evaluation.streak;
  }

  const todayLogs = logsForDay(logs, user.id, today);
  const newLogs = [];
  if (todayLogs.length === 0) {
    const required = (user.daily_goal_count || 1) * evaluation.multiplier;
    const { assigned, position } = advancePlan(user.plan_position || { book: 0, chapter: 1 }, required);
    for (const ref of assigned) {
      newLogs.push({
        user_id: user.id,
        target_date: today,
        book_chapter_ref: ref,
        is_catchup: evaluation.isCatchUp,
        required_multiplier: evaluation.multiplier,
        status: 'pending',
        sync_state: 'queued'
      });
    }
    updatedUser.plan_position = position;
  }

  return {
    user: updatedUser,
    newLogs,
    multiplier: evaluation.multiplier,
    isCatchUp: evaluation.isCatchUp,
    streakWasReset: evaluation.streakWasReset
  };
}

/**
 * After a chapter toggle, evaluate today's progress and advance the streak if
 * the full requirement just completed (R1/R3). Idempotent via last_completed_date.
 */
export function processCompletion({ user, logs, today }) {
  const todayLogs = logsForDay(logs, user.id, today);
  const multiplier = todayLogs.length ? Math.max(...todayLogs.map(l => l.required_multiplier || 1)) : 1;
  const required = (user.daily_goal_count || 1) * multiplier;
  const completed = todayLogs.filter(l => l.status === 'completed').length;

  const dayComplete = todayLogs.length > 0
    && todayLogs.length === required
    && completed === todayLogs.length;

  let updatedUser = user;
  let streakAdvanced = false;
  if (dayComplete && user.last_completed_date !== today) {
    const newStreak = (user.current_streak || 0) + 1;
    updatedUser = {
      ...user,
      current_streak: newStreak,
      longest_streak: Math.max(user.longest_streak || 0, newStreak),
      last_completed_date: today
    };
    streakAdvanced = true;
  }

  return {
    user: updatedUser,
    dayComplete,
    streakAdvanced,
    completed,
    required,
    remaining: Math.max(0, required - completed)
  };
}
