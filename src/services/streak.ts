// streak.ts — Deterministic habit enforcement & 2× catch-up engine.
// Pure functions: no db imports, all inputs passed in, timezone-explicit.
// Rules (from the GoWord Architectural Blueprint):
//  R1. Completing all assigned chapters before local midnight → current_streak + 1.
//  R2. If yesterday's required target remains incomplete after local midnight,
//      today's obligation becomes 2 × daily_goal_count (required_multiplier = 2).
//  R3. Completing the full 2× requirement on a catch-up day preserves and
//      advances the streak (+1).
//  R4. Failing to complete the 2× requirement resets current_streak to 0 on the
//      next rollover (and the new day returns to baseline 1×).
//  R5. A day with no records counts as missed. Never re-judge past days after a
//      timezone change.

const dateKeyFormatterCache = new Map<string, Intl.DateTimeFormat>();

export function localDateKey(date: Date | string, timeZone: string): string {
  const tz = timeZone || 'UTC';
  let fmt = dateKeyFormatterCache.get(tz);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    dateKeyFormatterCache.set(tz, fmt);
  }
  return fmt.format(date instanceof Date ? date : new Date(date));
}

export function addDays(dateKey: string, n: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

export interface ReadingLogLike {
  user_id: string;
  target_date: string;
  status: string;
  required_multiplier?: number;
}

export interface UserLike {
  id: string;
  current_streak?: number | null;
  longest_streak?: number | null;
  last_completed_date?: string | null;
  daily_goal_count?: number;
  plan_position?: { book: number; chapter: number };
  plan_version?: number;
  planVersion?: number;
}

export function logsForDay(
  logs: ReadingLogLike[],
  userId: string,
  dateKey: string,
): ReadingLogLike[] {
  return logs.filter(
    (l) => l.user_id === userId && l.target_date === dateKey,
  );
}

export function isDayComplete(
  logs: ReadingLogLike[],
  userId: string,
  dateKey: string,
): boolean {
  const dayLogs = logsForDay(logs, userId, dateKey);
  return (
    dayLogs.length > 0 && dayLogs.every((l) => l.status === 'completed')
  );
}

export function dayMultiplier(
  logs: ReadingLogLike[],
  userId: string,
  dateKey: string,
): number | null {
  const dayLogs = logsForDay(logs, userId, dateKey);
  if (dayLogs.length === 0) return null;
  return Math.max(...dayLogs.map((l) => l.required_multiplier || 1));
}

export interface EvaluateDayResult {
  streak: number;
  multiplier: number;
  isCatchUp: boolean;
  streakWasReset: boolean;
}

export function evaluateDay({
  user,
  logs,
  today,
}: {
  user: UserLike;
  logs: ReadingLogLike[];
  today: string;
}): EvaluateDayResult {
  const userId = user.id;
  const userLogs = logs.filter((l) => l.user_id === userId);
  const assignedDays = [...new Set(userLogs.map((l) => l.target_date))].sort();
  const lastAssigned = assignedDays.length
    ? assignedDays[assignedDays.length - 1]
    : null;

  let streak = user.current_streak || 0;
  let multiplier = 1;
  let streakWasReset = false;

  if (lastAssigned && lastAssigned < today) {
    let prevComplete = isDayComplete(userLogs, userId, lastAssigned);
    let prevMultiplier =
      dayMultiplier(userLogs, userId, lastAssigned) || 1;
    let d = addDays(lastAssigned, 1);
    while (d <= today) {
      if (!prevComplete) {
        if (prevMultiplier === 2) {
          streak = 0; // R4: failed catch-up resets the streak
          streakWasReset = true;
          multiplier = 1; // new day returns to baseline
        } else {
          multiplier = 2; // R2: missed normal day → 2× obligation
        }
      } else {
        multiplier = 1;
      }
      prevComplete = false; // every simulated day was left unopened
      prevMultiplier = multiplier;
      d = addDays(d, 1);
    }
  } else if (lastAssigned === today) {
    multiplier = dayMultiplier(userLogs, userId, today) || 1;
  }

  return { streak, multiplier, isCatchUp: multiplier === 2, streakWasReset };
}

export interface EnsureTodayResult {
  user: UserLike;
  newLogs: Array<{
    user_id: string;
    target_date: string;
    book_chapter_ref: string;
    is_catchup: boolean;
    required_multiplier: number;
    status: 'pending';
    plan_generation?: number;
  }>;
  multiplier: number;
  isCatchUp: boolean;
  streakWasReset: boolean;
}

export function ensureToday({
  user,
  logs,
  today,
  advancePlan,
}: {
  user: UserLike & { plan_position?: { book: number; chapter: number } };
  logs: ReadingLogLike[];
  today: string;
  advancePlan: (
    position: { book: number; chapter: number },
    count: number,
  ) => { assigned: string[]; position: { book: number; chapter: number } };
}): EnsureTodayResult {
  const evaluation = evaluateDay({ user, logs, today });

  let updatedUser = { ...user };
  if (evaluation.streak !== (user.current_streak || 0)) {
    updatedUser.current_streak = evaluation.streak;
  }

  const todayLogs = logsForDay(logs, user.id, today);
  const newLogs: EnsureTodayResult['newLogs'] = [];
  if (todayLogs.length === 0) {
    const required =
      (user.daily_goal_count || 1) * evaluation.multiplier;
    const { assigned, position } = advancePlan(
      user.plan_position || { book: 0, chapter: 1 },
      required,
    );
    for (const ref of assigned) {
      newLogs.push({
        user_id: user.id,
        target_date: today,
        book_chapter_ref: ref,
        is_catchup: evaluation.isCatchUp,
        required_multiplier: evaluation.multiplier,
        status: 'pending',
        plan_generation: user.plan_version ?? user.planVersion ?? 1,
      });
    }
    updatedUser.plan_position = position;
  }

  return {
    user: updatedUser,
    newLogs,
    multiplier: evaluation.multiplier,
    isCatchUp: evaluation.isCatchUp,
    streakWasReset: evaluation.streakWasReset,
  };
}

export interface ProcessCompletionResult {
  user: UserLike;
  dayComplete: boolean;
  streakAdvanced: boolean;
  completed: number;
  required: number;
  remaining: number;
}

export function processCompletion({
  user,
  logs,
  today,
}: {
  user: UserLike;
  logs: ReadingLogLike[];
  today: string;
}): ProcessCompletionResult {
  const todayLogs = logsForDay(logs, user.id, today);
  const multiplier = todayLogs.length
    ? Math.max(...todayLogs.map((l) => l.required_multiplier || 1))
    : 1;
  const required = (user.daily_goal_count || 1) * multiplier;
  const completed = todayLogs.filter((l) => l.status === 'completed').length;

  const dayComplete =
    todayLogs.length > 0 &&
    todayLogs.length === required &&
    completed === todayLogs.length;

  let updatedUser = user;
  let streakAdvanced = false;
  if (
    dayComplete &&
    user.last_completed_date !== today
  ) {
    const newStreak = (user.current_streak || 0) + 1;
    updatedUser = {
      ...user,
      current_streak: newStreak,
      longest_streak: Math.max(user.longest_streak || 0, newStreak),
      last_completed_date: today,
    };
    streakAdvanced = true;
  }

  return {
    user: updatedUser,
    dayComplete,
    streakAdvanced,
    completed,
    required,
    remaining: Math.max(0, required - completed),
  };
}
