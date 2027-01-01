'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { getLocalDb } from '@/db/local';
import { localDateKey, evaluateDay, ensureToday, processCompletion, addDays } from '@/services/streak';
import { advancePlan } from '@/services/books';
import TopBar from '@/components/top-bar';
import BottomNav from '@/components/bottom-nav';
import StreakProgressCard from '@/components/streak-progress-card';
import CatchUpBanner from '@/components/catch-up-banner';
import ChapterRow from '@/components/chapter-row';

export default function TodayPage() {
  const router = useRouter();
  const { user, db, updateUser } = useAuth();
  const [today, setToday] = useState<string>('');
  const [logs, setLogs] = useState<Array<any>>([]);
  const [evaluation, setEvaluation] = useState<{ streak: number; multiplier: number; isCatchUp: boolean } | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (!user || !db) return;
    setLoading(true);
    const tz = user.timezone || 'UTC';
    const todayKey = localDateKey(new Date(), tz);
    setToday(todayKey);

    const allLogs = await db.reading_logs.where('user_id').equals(user.id).toArray();
    setLogs(allLogs.filter((l) => l.target_date === todayKey));

    const ev = evaluateDay({ user, logs: allLogs, today: todayKey });
    setEvaluation(ev);

    if (ev.streak !== (user.current_streak || 0)) {
      await updateUser({ current_streak: ev.streak });
    }

    const { user: nextUser, newLogs } = ensureToday({
      user,
      logs: allLogs,
      today: todayKey,
      advancePlan,
    });
    if (newLogs.length) {
      await db.reading_logs.bulkAdd(newLogs.map((l) => ({ ...l, completed_at: null, id: `log-${user.id}-${l.target_date}-${l.book_chapter_ref}`, updated_at: new Date().toISOString(), sync_state: 'queued' as const })));
      await updateUser(nextUser);
      const todayLogs = await db.reading_logs.where('user_id').equals(user.id).and((l) => l.target_date === todayKey).toArray();
      setLogs(todayLogs);
    }
    setLoading(false);
  }, [user, db, updateUser]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const handleToggle = useCallback(async (logId: string, checked: boolean) => {
    if (!user || !db) return;
    const log = await db.reading_logs.get(logId);
    if (!log) return;
    const now = new Date().toISOString();
    await db.reading_logs.update(logId, {
      status: checked ? 'completed' : 'pending',
      completed_at: checked ? now : null,
      updated_at: now,
      sync_state: 'queued',
    });

    const allLogs = await db.reading_logs.where('user_id').equals(user.id).toArray();
    const result = processCompletion({ user, logs: allLogs, today });
    if (result.streakAdvanced) {
      await updateUser(result.user);
    }
    const todayLogs = await db.reading_logs.where('user_id').equals(user.id).and((l) => l.target_date === today).toArray();
    setLogs(todayLogs);
  }, [user, db, updateUser, today]);

  const openReader = useCallback((ref: string) => {
    router.push(`/read/${encodeURIComponent(ref)}`);
  }, [router]);

  if (loading || !user || !db) return null;

  const todayLogs = logs;
  const completed = todayLogs.filter((l) => l.status === 'completed').length;
  const target = Math.max(1, user.daily_goal_count || 1) * (evaluation?.multiplier || 1);
  const complete = todayLogs.length > 0 && todayLogs.length === target && completed === todayLogs.length;

  return (
    <div style={{ maxWidth: 680, margin: '0 auto', paddingBottom: 80, minHeight: '100vh' }}>
      <TopBar title="Today" />
      {!todayLogs.length ? (
        <div style={{ padding: 24, textAlign: 'center', marginTop: 40 }}>
          <h2 style={{ fontFamily: 'var(--font-serif, Literata)', fontSize: 24, color: 'var(--accent, #8b4513)', marginBottom: 8 }}>
            Set Your Daily Goal
          </h2>
          <p style={{ color: 'var(--muted-foreground, #666)', marginBottom: 20 }}>
            Choose how many chapters you'd like to read each day.
          </p>
          <select
            id="goal-select"
            style={{ padding: '10px 14px', fontSize: 14, borderRadius: 10, border: `1px solid var(--border, #ddd)`, marginBottom: 16 }}
          >
            {[1, 2, 3, 4, 5].map((v) => (
              <option key={v} value={v} defaultChecked={v === (user.daily_goal_count || 5)}>
                {v} chapter{v > 1 ? 's' : ''}
              </option>
            ))}
          </select>
          <button
            className="btn btn-primary btn-block"
            onClick={async () => {
              const el = document.getElementById('goal-select') as HTMLSelectElement | null;
              const goal = el ? parseInt(el.value, 10) : 5;
              await updateUser({ daily_goal_count: goal, plan_position: { book: 0, chapter: 1 } });
              await refresh();
            }}
            style={{ width: '100%', minHeight: 44 }}
          >
            Start Reading
          </button>
        </div>
      ) : (
        <>
          {evaluation?.isCatchUp && completed < target && (
            <CatchUpBanner
              isActive
              multiplier={evaluation.multiplier}
              remainingCount={Math.max(0, target - completed)}
            />
          )}
          <StreakProgressCard
            currentStreak={evaluation?.streak || 0}
            completed={completed}
            target={target}
          />
          <div style={{ padding: '0 16px' }}>
            <div style={{ marginBottom: 12 }}>
              {todayLogs.map((log, i) => (
                <ChapterRow
                  key={log.id}
                  step={i + 1}
                  logId={log.id}
                  bookChapterRef={log.book_chapter_ref}
                  isCatchUp={log.is_catchup}
                  status={log.status}
                  onToggle={handleToggle}
                  onOpen={openReader}
                />
              ))}
            </div>
            <div style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
              <button
                onClick={() => openReader(todayLogs[0]?.book_chapter_ref || '')}
                style={{
                  flex: 1,
                  minHeight: 44,
                  background: 'var(--accent, #8b4513)',
                  color: '#fff',
                  border: 'none',
                  borderRadius: 10,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Open Today's Reading
              </button>
              <button
                onClick={() => router.push('/lens')}
                style={{
                  flex: 1,
                  minHeight: 44,
                  border: `1px solid var(--border, #ddd)`,
                  background: 'var(--card, #fff)',
                  color: 'var(--ink, #2b241c)',
                  borderRadius: 10,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Write / Dictate Learn
              </button>
            </div>
            {complete && (
              <div
                style={{
                  padding: 16,
                  borderRadius: 12,
                  border: `1px solid var(--border, #ddd)`,
                  background: 'var(--surface, #f5efe6)',
                  marginBottom: 20,
                }}
              >
                <div style={{ fontSize: 11, color: 'var(--muted-foreground, #666)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 8 }}>
                  Next Batch
                </div>
                <div style={{ fontFamily: 'var(--font-serif, Literata)', fontSize: 17, color: 'var(--accent, #8b4513)', marginBottom: 10 }}>
                  Start Next Reading: {todayLogs.map((l) => l.book_chapter_ref).join(', ')}
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    onClick={async () => {
                      const pos = user.plan_position || { book: 0, chapter: 1 };
                      const count = user.daily_goal_count || 1;
                      const { assigned, position } = advancePlan(pos, count);
                      const scheduled = addDays(today, 1);
                      const now = new Date().toISOString();
                      await db.reading_logs.bulkAdd(
                        assigned.map((ref) => ({
                          id: `log-ra-${user.id}-${scheduled}-${ref}`,
                          user_id: user.id,
                          target_date: scheduled,
                          book_chapter_ref: ref,
                          is_catchup: false,
                          required_multiplier: 1,
                          status: 'pending',
                          completed_at: null,
                          updated_at: now,
                          sync_state: 'queued',
                        }))
                      );
                      await updateUser({ plan_position: position });
                      await refresh();
                    }}
                    style={{
                      flex: 1,
                      minHeight: 40,
                      background: 'var(--accent, #8b4513)',
                      color: '#fff',
                      border: 'none',
                      borderRadius: 8,
                      fontWeight: 600,
                      cursor: 'pointer',
                      fontSize: 13,
                    }}
                  >
                    Read Next Batch Now
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      )}
      <BottomNav active="Today" />
    </div>
  );
}
