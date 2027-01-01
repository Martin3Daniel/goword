import {
  advancePlan,
  planPositionFromRef,
  refFor,
  type PlanPosition,
} from './books';
import {
  evaluateDay,
  localDateKey,
  type ReadingLogLike,
  type UserLike,
} from './streak';
import type { DbReadingLog, DbUser, GoWordDb } from '@/db/local';
import { recordReadingLog } from '@/db/repositories';

export type PlanTranslation = 'kjv' | 'web';
export type PlanTheme = 'light' | 'dark' | 'system';

export interface PlanConfig {
  startBook: number;
  startChapter: number;
  dailyGoal: number;
  translation: PlanTranslation;
  fontScale: number;
  theme: PlanTheme;
  planVersion: number;
}

export interface PlanPatch {
  startBook?: number;
  startChapter?: number;
  dailyGoal?: number;
  translation?: PlanTranslation;
  fontScale?: number;
  theme?: PlanTheme;
  markComplete?: boolean;
}

export interface ReconcileOptions {
  today?: string;
  startOverride?: boolean;
}

export interface BatchResult {
  assigned: string[];
  position: PlanPosition;
  multiplier: number;
  isCatchUp: boolean;
}

export function isCurrentGeneration(
  log: Pick<DbReadingLog, 'plan_generation'>,
  planVersion: number,
): boolean {
  return (log.plan_generation ?? 0) === 0 || log.plan_generation === planVersion;
}

export function normalizeUserPlan(
  user: DbUser,
  cache?: PlanConfig | null,
): DbUser {
  const start =
    planPositionFromRef(user.start_ref) ??
    user.plan_position ?? { book: 0, chapter: 1 };
  const startBook = Math.max(
    0,
    user.startBook ?? cache?.startBook ?? start.book,
  );
  const startChapter = Math.max(
    1,
    user.startChapter ?? cache?.startChapter ?? start.chapter,
  );

  return {
    ...user,
    startBook,
    startChapter,
    planVersion: Math.max(1, user.planVersion ?? cache?.planVersion ?? 1),
    plan_position: user.plan_position ?? { book: startBook, chapter: startChapter },
    daily_goal_count: Math.max(1, user.daily_goal_count ?? cache?.dailyGoal ?? 1),
    translation: user.translation === 'web' ? 'web' : 'kjv',
    font_scale: user.font_scale ?? cache?.fontScale ?? 1,
    theme: (user.theme ?? cache?.theme ?? 'system') as PlanTheme,
  };
}

export function planConfigFromUser(user: DbUser): PlanConfig {
  return {
    startBook: user.startBook ?? user.plan_position.book,
    startChapter: user.startChapter ?? user.plan_position.chapter,
    dailyGoal: user.daily_goal_count,
    translation: user.translation === 'web' ? 'web' : 'kjv',
    fontScale: user.font_scale,
    theme: (user.theme ?? 'system') as PlanTheme,
    planVersion: user.planVersion ?? 1,
  };
}

export function buildAssignedBatch(
  start: PlanPosition,
  dailyGoal: number,
  logs: ReadingLogLike[],
  today: string,
): BatchResult {
  const probe = {
    id: 'plan-probe',
    daily_goal_count: dailyGoal,
    plan_position: start,
  } as UserLike;
  const evaluation = evaluateDay({ user: probe, logs, today });
  const required = Math.max(1, dailyGoal) * evaluation.multiplier;
  const { assigned, position } = advancePlan(start, required);
  return {
    assigned,
    position,
    multiplier: evaluation.multiplier,
    isCatchUp: evaluation.isCatchUp,
  };
}

export function resolveBatchStart(
  user: DbUser,
  logs: DbReadingLog[],
  today: string,
  startOverride: boolean,
): PlanPosition {
  if (startOverride) {
    return {
      book: user.startBook ?? user.plan_position.book,
      chapter: user.startChapter ?? user.plan_position.chapter,
    };
  }

  const todayLogs = logs
    .filter((log) => log.target_date === today)
    .map((log) => ({ log, position: planPositionFromRef(log.book_chapter_ref) }))
    .filter((entry): entry is { log: DbReadingLog; position: PlanPosition } =>
      Boolean(entry.position),
    )
    .sort((a, b) => a.position.book - b.position.book || a.position.chapter - b.position.chapter);
  const first = todayLogs[0]?.log;
  if (first) {
    const parsed = planPositionFromRef(first.book_chapter_ref);
    if (parsed) return parsed;
  }

  return (
    user.plan_position ?? {
      book: user.startBook ?? 0,
      chapter: user.startChapter ?? 1,
    }
  );
}

export async function reconcilePlan(
  db: GoWordDb,
  user: DbUser,
  options: ReconcileOptions = {},
): Promise<DbUser> {
  const today = options.today ?? localDateKey(new Date(), user.timezone);
  const allLogs = await db.reading_logs
    .where('user_id')
    .equals(user.id)
    .toArray();
  const generation = Math.max(1, user.planVersion ?? 1);
  const start = resolveBatchStart(user, allLogs, today, Boolean(options.startOverride));
  const batch = buildAssignedBatch(
    start,
    user.daily_goal_count,
    allLogs,
    today,
  );
  const existing = new Set(
    allLogs
      .filter(
        (log) =>
          log.target_date === today && isCurrentGeneration(log, generation),
      )
      .map((log) => log.book_chapter_ref),
  );
  const now = new Date().toISOString();

  for (const ref of batch.assigned) {
    if (existing.has(ref)) continue;
    await recordReadingLog(db, {
      id: `log-${user.id}-${today}-${ref}-v${generation}`,
      user_id: user.id,
      target_date: today,
      book_chapter_ref: ref,
      is_catchup: batch.isCatchUp,
      required_multiplier: batch.multiplier,
      status: 'pending',
      completed_at: null,
      updated_at: now,
      sync_state: 'queued',
      plan_generation: generation,
    });
  }

  return { ...user, plan_position: batch.position };
}

export function planCacheKey(userId: string): string {
  return `goword.plan.${userId}`;
}

export function readPlanCache(userId: string): PlanConfig | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(planCacheKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PlanConfig>;
    if (
      typeof parsed.startBook !== 'number' ||
      typeof parsed.startChapter !== 'number' ||
      typeof parsed.dailyGoal !== 'number'
    ) {
      return null;
    }
    return {
      startBook: parsed.startBook,
      startChapter: parsed.startChapter,
      dailyGoal: parsed.dailyGoal,
      translation: parsed.translation === 'web' ? 'web' : 'kjv',
      fontScale: parsed.fontScale ?? 1,
      theme: parsed.theme ?? 'system',
      planVersion: Math.max(1, parsed.planVersion ?? 1),
    };
  } catch {
    return null;
  }
}

export function writePlanCache(user: DbUser): void {
  if (typeof window === 'undefined') return;
  const config = planConfigFromUser(user);
  try {
    window.localStorage.setItem(
      planCacheKey(user.id),
      JSON.stringify({ ...config, updatedAt: new Date().toISOString() }),
    );
  } catch {
    // Storage can be unavailable in private mode; Dexie remains the source.
  }
}