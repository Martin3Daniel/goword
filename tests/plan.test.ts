import { describe, expect, it } from 'vitest';
import type { DbReadingLog, DbUser } from '@/db/local';
import {
  buildAssignedBatch,
  isCurrentGeneration,
  normalizeUserPlan,
  resolveBatchStart,
} from '@/services/plan';

function log(over: Partial<DbReadingLog>): DbReadingLog {
  return {
    id: 'l1',
    user_id: 'u1',
    target_date: '2026-12-31',
    book_chapter_ref: 'Judges 2',
    is_catchup: false,
    required_multiplier: 1,
    status: 'pending',
    completed_at: null,
    updated_at: '2026-12-31T00:00:00.000Z',
    sync_state: 'queued',
    ...over,
  };
}

const user: DbUser = {
  id: 'u1',
  timezone: 'UTC',
  daily_goal_count: 5,
  start_ref: 'Judges 2',
  startBook: 6,
  startChapter: 2,
  planVersion: 3,
  plan_position: { book: 6, chapter: 2 },
  translation: 'kjv',
  font_scale: 1,
  theme: 'system',
  onboarded: true,
  current_streak: 0,
  last_completed_date: null,
  updated_at: '2026-12-31T00:00:00.000Z',
};

describe('plan start position', () => {
  it('keeps the chapter when starting at Judges 2', () => {
    const batch = buildAssignedBatch({ book: 6, chapter: 2 }, 5, [], '2026-12-31');
    expect(batch.assigned).toEqual([
      'Judges 2',
      'Judges 3',
      'Judges 4',
      'Judges 5',
      'Judges 6',
    ]);
    expect(batch.position).toEqual({ book: 6, chapter: 7 });
  });

  it('resumes from the earliest chapter in today’s logs when only the goal changes', () => {
    const logs = [
      log({ id: 'a', book_chapter_ref: 'Judges 4' }),
      log({ id: 'b', book_chapter_ref: 'Judges 2' }),
      log({ id: 'c', book_chapter_ref: 'Judges 3' }),
    ];
    expect(resolveBatchStart(user, logs, '2026-12-31', false)).toEqual({
      book: 6,
      chapter: 2,
    });
  });

  it('uses the explicit new start when the start point changes', () => {
    const logs = [log({ id: 'a', book_chapter_ref: 'Genesis 1' })];
    expect(resolveBatchStart(user, logs, '2026-12-31', true)).toEqual({
      book: 6,
      chapter: 2,
    });
  });

  it('treats pre-generation logs as current and old generations as stale', () => {
    expect(isCurrentGeneration({ plan_generation: undefined }, 3)).toBe(true);
    expect(isCurrentGeneration({ plan_generation: 0 }, 3)).toBe(true);
    expect(isCurrentGeneration({ plan_generation: 3 }, 3)).toBe(true);
    expect(isCurrentGeneration({ plan_generation: 2 }, 3)).toBe(false);
  });

  it('normalizes an old profile from its start ref', () => {
    const normalized = normalizeUserPlan({
      ...user,
      startBook: undefined,
      startChapter: undefined,
      planVersion: undefined,
      plan_position: { book: 6, chapter: 9 },
    });
    expect(normalized.startBook).toBe(6);
    expect(normalized.startChapter).toBe(2);
    expect(normalized.planVersion).toBe(1);
  });
});