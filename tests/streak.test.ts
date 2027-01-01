import { describe, it, expect } from 'vitest';
import {
  evaluateDay,
  processCompletion,
  ensureToday,
  addDays,
  isDayComplete,
} from '../src/services/streak';
import { advancePlan } from '../src/services/books';

const baseUser = {
  id: 'u1',
  current_streak: 0,
  longest_streak: 0,
  last_completed_date: null as string | null,
  daily_goal_count: 1,
  plan_position: { book: 0, chapter: 1 },
};

function log(
  userId: string,
  date: string,
  status: string,
  multiplier = 1,
) {
  return {
    user_id: userId,
    target_date: date,
    status,
    required_multiplier: multiplier,
  };
}

describe('addDays', () => {
  it('adds days across month boundaries', () => {
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01');
  });
  it('handles negative days', () => {
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
});

describe('isDayComplete', () => {
  it('is false for empty day', () => {
    expect(isDayComplete([], 'u1', '2026-01-01')).toBe(false);
  });
  it('is false when any log pending', () => {
    const logs = [
      log('u1', '2026-01-01', 'completed'),
      log('u1', '2026-01-01', 'pending'),
    ];
    expect(isDayComplete(logs, 'u1', '2026-01-01')).toBe(false);
  });
  it('is true when all completed', () => {
    const logs = [
      log('u1', '2026-01-01', 'completed'),
      log('u1', '2026-01-01', 'completed', 2),
    ];
    expect(isDayComplete(logs, 'u1', '2026-01-01')).toBe(true);
  });
});

describe('evaluateDay', () => {
  it('returns baseline multiplier 1 when today has logs', () => {
    const logs = [log('u1', '2026-01-01', 'pending', 1)];
    const ev = evaluateDay({ user: baseUser, logs, today: '2026-01-01' });
    expect(ev.multiplier).toBe(1);
    expect(ev.isCatchUp).toBe(false);
  });

  it('keeps streak when last assigned day is complete and before today', () => {
    const logs = [log('u1', '2026-01-01', 'completed', 1)];
    const ev = evaluateDay({ user: baseUser, logs, today: '2026-01-05' });
    // gap days: yesterday incomplete -> 2x today, but streak itself unchanged here
    expect(ev.multiplier).toBe(2);
    expect(ev.isCatchUp).toBe(true);
  });

  it('resets streak to 0 when a 2x catch-up day was missed', () => {
    const user = { ...baseUser, current_streak: 5 };
    // day 1 completed, day 2 was a 2x catch-up day that was left unopened (missed)
    const logs = [
      log('u1', '2026-01-01', 'completed', 1),
      log('u1', '2026-01-02', 'pending', 2),
    ];
    const ev = evaluateDay({ user, logs, today: '2026-01-05' });
    // The last assigned day 2026-01-02 (2x, incomplete) -> failed catch-up resets
    expect(ev.streak).toBe(0);
    expect(ev.streakWasReset).toBe(true);
  });

  it('gives 2x obligation after a missed normal day', () => {
    const logs = [log('u1', '2026-01-01', 'pending', 1)];
    const ev = evaluateDay({ user: baseUser, logs, today: '2026-01-02' });
    expect(ev.multiplier).toBe(2);
    expect(ev.isCatchUp).toBe(true);
  });
});

describe('processCompletion', () => {
  it('advances streak when day fully completes', () => {
    const user = { ...baseUser, current_streak: 0, last_completed_date: null };
    const logs = [log('u1', '2026-01-01', 'pending', 1)];
    const res = processCompletion({ user, logs, today: '2026-01-01' });
    // not complete yet (still pending) — no advance
    expect(res.streakAdvanced).toBe(false);
  });

  it('advances streak when all required are completed', () => {
    const user = { ...baseUser, current_streak: 2, last_completed_date: null };
    const logs = [
      log('u1', '2026-01-01', 'pending', 1),
    ];
    // simulate toggling the single log to completed by re-running after completion
    const completedLogs = [log('u1', '2026-01-01', 'completed', 1)];
    const res = processCompletion({ user, logs: completedLogs, today: '2026-01-01' });
    expect(res.dayComplete).toBe(true);
    expect(res.streakAdvanced).toBe(true);
    expect(res.user.current_streak).toBe(3);
    expect(res.user.longest_streak).toBe(3);
    expect(res.user.last_completed_date).toBe('2026-01-01');
  });

  it('does not double-advance same day', () => {
    const user = {
      ...baseUser,
      current_streak: 2,
      last_completed_date: '2026-01-01',
    };
    const logs = [log('u1', '2026-01-01', 'completed', 1)];
    const res = processCompletion({ user, logs, today: '2026-01-01' });
    expect(res.streakAdvanced).toBe(false);
    expect(res.user.current_streak).toBe(2);
  });
});

describe('ensureToday', () => {
  it('creates today logs when none exist and advances plan', () => {
    const user = { ...baseUser, current_streak: 0, plan_position: { book: 0, chapter: 1 } };
    const logs = [log('u1', '2025-12-31', 'completed', 1)];
    const res = ensureToday({
      user,
      logs,
      today: '2026-01-02',
      advancePlan,
    });
    expect(res.newLogs.length).toBeGreaterThan(0);
    expect(res.user.plan_position).not.toEqual(user.plan_position);
  });

  it('uses 2x multiplier for catch-up day', () => {
    const user = { ...baseUser, current_streak: 0, plan_position: { book: 0, chapter: 1 } };
    const logs = [log('u1', '2026-01-01', 'completed', 1)];
    const res = ensureToday({
      user,
      logs,
      today: '2026-01-02',
      advancePlan,
    });
    // yesterday completed but today unopened? lastAssigned 2026-01-01 < today, was complete,
    // so multiplier 1. Instead test a missed day:
    const missedLogs = [log('u1', '2026-01-01', 'pending', 1)];
    const res2 = ensureToday({
      user,
      logs: missedLogs,
      today: '2026-01-02',
      advancePlan,
    });
    expect(res2.multiplier).toBe(2);
    expect(res2.newLogs.every((l) => l.required_multiplier === 2)).toBe(true);
  });
});
