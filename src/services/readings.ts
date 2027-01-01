import type { DbReadingLog, DbUser } from '@/db/local';
import { processCompletion, type UserLike } from './streak';

export interface MarkReadResult {
  log: DbReadingLog;
  user: UserLike;
  dayComplete: boolean;
  streakAdvanced: boolean;
  completed: number;
  required: number;
  remaining: number;
}

/**
 * Mark a chapter in today's batch as read.
 * Throws when the chapter is not part of today's assignment so the UI can
 * show a clear state instead of silently mutating the plan.
 */
export async function markChapterRead(
  db: { reading_logs: any },
  user: UserLike,
  ref: string,
  today: string,
): Promise<MarkReadResult> {
  const allLogs = (await db.reading_logs.where('user_id').equals(user.id).toArray()) as DbReadingLog[];
  const index = allLogs.findIndex(
    (l) => l.user_id === user.id && l.target_date === today && l.book_chapter_ref === ref,
  );
  if (index < 0) {
    throw new Error('This chapter is not part of today\'s reading.');
  }

  const now = new Date().toISOString();
  const updated = allLogs.map((l, i) =>
    i === index
      ? {
          ...l,
          status: 'completed' as const,
          completed_at: now,
          updated_at: now,
          sync_state: 'queued' as const,
        }
      : l,
  );

  await db.reading_logs.put(updated[index]);
  const result = processCompletion({ user, logs: updated, today });

  return {
    log: updated[index],
    user: result.user,
    dayComplete: result.dayComplete,
    streakAdvanced: result.streakAdvanced,
    completed: result.completed,
    required: result.required,
    remaining: result.remaining,
  };
}

export async function unmarkChapterRead(
  db: { reading_logs: any },
  user: UserLike,
  ref: string,
  today: string,
): Promise<DbReadingLog> {
  const allLogs = (await db.reading_logs.where('user_id').equals(user.id).toArray()) as DbReadingLog[];
  const log = allLogs.find(
    (l) => l.user_id === user.id && l.target_date === today && l.book_chapter_ref === ref,
  );
  if (!log) throw new Error('Chapter not found for today.');
  const now = new Date().toISOString();
  const updated = { ...log, status: 'pending' as const, completed_at: null, updated_at: now, sync_state: 'queued' as const };
  await db.reading_logs.put(updated);

  await db.reading_logs.put(updated);
  return updated;
}