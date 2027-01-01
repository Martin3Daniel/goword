'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { localDateKey, evaluateDay, ensureToday, addDays } from '@/services/streak';
import { advancePlan } from '@/services/books';
import TopBar from '@/components/top-bar';
import BottomNav from '@/components/bottom-nav';
import StreakProgressCard from '@/components/streak-progress-card';
import CatchUpBanner from '@/components/catch-up-banner';
import ChapterRow from '@/components/chapter-row';

export default function TrackerPage() {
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

    const { user: nextUser, newLogs } = ensureToday({
      user,
      logs: allLogs,
      today: todayKey,
      advancePlan,
    });
    if (newLogs.length) {
      await db.reading_logs.bulkAdd(newLogs.map((l) => ({ ...l, completed_at: null, id: `log-${user.id}-${l.target_date}-${l.book_chapter_ref}`, updated_at: new Date().toISOString(), sync_state: 'queued' as const })));
      await updateUser(nextUser);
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
    const todayLogs = allLogs.filter((l) => l.target_date === today);
    setLogs(todayLogs);
  }, [user, db, today]);

  const openReader = useCallback((ref: string) => {
    router.push(`/read/${encodeURIComponent(ref)}`);
  }, [router]);

  if (loading || !user || !db) return null;

  const completed = logs.filter((l) => l.status === 'completed').length;
  const target = Math.max(1, user.daily_goal_count || 1) * (evaluation?.multiplier || 1);
  const complete = logs.length > 0 && logs.length === target && completed === logs.length;
  const regular = logs.filter((l) => !l.is_catchup);
  const catchup = logs.filter((l) => l.is_catchup);

  return (
    <div style={{ maxWidth: 680, margin: '0 auto', paddingBottom: 80, minHeight: '100vh' }}>
      <TopBar title="Tracker" />
      <div style={{ padding: '0 16px' }}>
        <div style={{ marginBottom: 16 }}>
          <div style={{ fontFamily: 'var(--font-serif, Literata)', fontSize: 20, color: 'var(--accent, #8b4513)', marginBottom: 4 }}>
            {today}
          </div>
          <p style={{ margin: 0, color: 'var(--muted-foreground, #666)', fontSize: 13 }}>
            {completed} / {target} chapters completed{evaluation?.isCatchUp ? ' · 2× Catch-Up day' : ''}
          </p>
        </div>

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

        {regular.length && (
          <>
            <div style={{ fontSize: 11, color: 'var(--muted-foreground, #666)', textTransform: 'uppercase', letterSpacing: '0.5px', fontWeight: 600, marginBottom: 8 }}>
              Chapters
            </div>
            {regular.map((log, i) => (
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
          </>
        )}

        {catchup.length && (
          <>
            <div style={{ fontSize: 11, color: 'var(--muted-foreground, #666)', textTransform: 'uppercase', letterSpacing: '0.5px', fontWeight: 600, margin: '20px 0 8px' }}>
              2× Catch-Up Slots
            </div>
            {catchup.map((log, i) => (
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
          </>
        )}

        {complete && (
          <div
            style={{
              padding: 16,
              borderRadius: 12,
              border: `1px solid var(--border, #ddd)`,
              background: 'var(--surface, #f5efe6)',
              marginTop: 20,
            }}
          >
            <div style={{ fontSize: 11, color: 'var(--muted-foreground, #666)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 8 }}>
              Next Batch
            </div>
            <div style={{ fontFamily: 'var(--font-serif, Literata)', fontSize: 16, color: 'var(--accent, #8b4513)', marginBottom: 10 }}>
              Start Next Reading: {logs.map((l) => l.book_chapter_ref).join(', ')}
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
      <BottomNav active="Tracker" />
    </div>
  );
}
