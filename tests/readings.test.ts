import { describe, expect, it } from 'vitest';
import type { DbReadingLog, DbUser } from '@/db/local';
import { markChapterRead, unmarkChapterRead } from '@/services/readings';

function log(over: Partial<DbReadingLog>): DbReadingLog {
  return {
    id: 'l1',
    user_id: 'u1',
    target_date: '2026-12-31',
    book_chapter_ref: 'Genesis 1',
    is_catchup: false,
    required_multiplier: 1,
    status: 'pending',
    completed_at: null,
    updated_at: '2026-12-31T00:00:00.000Z',
    sync_state: 'queued',
    ...over,
  };
}

function fakeDb(logs: DbReadingLog[]) {
  const queue: Array<Record<string, unknown>> = [];
  return {
    reading_logs: {
      where: (_field: string) => ({
        equals: (_value: string) => ({
          toArray: async () => logs,
        }),
      }),
      put: async (l: DbReadingLog) => {
        const i = logs.findIndex((x) => x.id === l.id);
        if (i >= 0) logs[i] = l;
        else logs.push(l);
      },
      get: async (id: string) => logs.find((x) => x.id === id),
    },
    sync_queue: {
      get: async (id: string) => queue.find((entry) => entry.id === id),
      put: async (entry: Record<string, unknown>) => {
        const i = queue.findIndex((x) => x.id === entry.id);
        if (i >= 0) queue[i] = entry;
        else queue.push(entry);
      },
    },
    transaction: async (...args: unknown[]) => {
      const fn = args[args.length - 1] as () => Promise<unknown>;
      return fn();
    },
  } as any;
}

const user: DbUser = {
  id: 'u1',
  timezone: 'UTC',
  daily_goal_count: 2,
  start_ref: 'Genesis 1',
  plan_position: { book: 0, chapter: 1 },
  translation: 'kjv',
  font_scale: 1,
  theme: 'light',
  onboarded: true,
  current_streak: 0,
  last_completed_date: null,
  updated_at: '2026-12-31T00:00:00.000Z',
};

describe('readings: mark as read', () => {
  it('completes a chapter and advances the streak when the day is done', async () => {
    const singleUser = { ...user, daily_goal_count: 1 };
    const logs = [log({ id: 'l1', book_chapter_ref: 'Genesis 1', status: 'pending' })];
    const db = fakeDb(logs);
    const result = await markChapterRead(db, singleUser, 'Genesis 1', '2026-12-31');

    expect(result.log.status).toBe('completed');
    expect(result.completed).toBe(1);
    expect(result.dayComplete).toBe(true);
    expect(result.streakAdvanced).toBe(true);
    expect(result.user.current_streak).toBe(1);
    expect(result.user.last_completed_date).toBe('2026-12-31');
  });

  it('does not advance the streak when chapters remain', async () => {
    const logs = [
      log({ id: 'l1', book_chapter_ref: 'Genesis 1', status: 'pending' }),
      log({ id: 'l2', book_chapter_ref: 'Genesis 2', status: 'pending' }),
    ];
    const db = fakeDb(logs);
    const result = await markChapterRead(db, user, 'Genesis 1', '2026-12-31');
    expect(result.dayComplete).toBe(false);
    expect(result.streakAdvanced).toBe(false);
    expect(result.user.current_streak).toBe(0);
  });

  it('rejects a chapter that is not assigned today', async () => {
    const logs = [log({ id: 'l1', book_chapter_ref: 'Genesis 1' })];
    const db = fakeDb(logs);
    await expect(markChapterRead(db, user, 'Exodus 1', '2026-12-31')).rejects.toThrow(
      /not part of today/,
    );
  });

  it('unmarks a chapter back to pending', async () => {
    const logs = [
      log({ id: 'l1', book_chapter_ref: 'Genesis 1', status: 'completed', completed_at: '2026-12-31T01:00:00.000Z' }),
    ];
    const db = fakeDb(logs);
    const updated = await unmarkChapterRead(db, user, 'Genesis 1', '2026-12-31');
    expect(updated.status).toBe('pending');
    expect(updated.completed_at).toBeNull();
  });
});