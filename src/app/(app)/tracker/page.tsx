'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Check,
  ChevronRight,
  Flame,
  PenLine,
  RotateCcw,
  Target,
  BookOpen,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import {
  addDays,
  ensureToday,
  evaluateDay,
  localDateKey,
  processCompletion,
} from '@/services/streak';
import { advancePlan } from '@/services/books';
import type { DbReadingLog } from '@/db/local';
import TopBar from '@/components/top-bar';
import BottomNav from '@/components/bottom-nav';
import StreakHero, { type WeekDay } from '@/components/streak-hero';

export default function TrackerPage() {
  const { user, db, updateUser } = useAuth();
  const [today, setToday] = useState('');
  const [logs, setLogs] = useState<DbReadingLog[]>([]);
  const [allLogs, setAllLogs] = useState<DbReadingLog[]>([]);
  const [evaluation, setEvaluation] = useState<{
    streak: number;
    multiplier: number;
    isCatchUp: boolean;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!user || !db) return;
    setLoading(true);
    const tz = user.timezone || 'UTC';
    const todayKey = localDateKey(new Date(), tz);
    setToday(todayKey);

    const allLogs = await db.reading_logs.where('user_id').equals(user.id).toArray();
    const todayLogs = allLogs.filter((l) => l.target_date === todayKey);
    setLogs(todayLogs);
    setAllLogs(allLogs);
    setEvaluation(evaluateDay({ user, logs: allLogs, today: todayKey }));

    const { user: nextUser, newLogs } = ensureToday({
      user,
      logs: allLogs,
      today: todayKey,
      advancePlan,
    });
    if (newLogs.length) {
      const now = new Date().toISOString();
      await db.reading_logs.bulkAdd(
        newLogs.map((l) => ({
          ...l,
          completed_at: null,
          id: `log-${user.id}-${l.target_date}-${l.book_chapter_ref}`,
          updated_at: now,
          sync_state: 'queued' as const,
        })),
      );
      await updateUser(nextUser);
    }
    setLoading(false);
  }, [user, db, updateUser]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const week = useMemo<WeekDay[]>(() => {
    if (!today) return [];
    return Array.from({ length: 7 }, (_, i) => {
      const date = addDays(today, i - 6);
      const done = allLogs.some(
        (l) => l.target_date === date && l.status === 'completed',
      );
      return {
        label: new Date(`${date}T12:00:00`).toLocaleDateString([], { weekday: 'short' }).slice(0, 1),
        done,
        today: date === today,
      };
    });
  }, [allLogs, today]);

  const completed = logs.filter((l) => l.status === 'completed').length;
  const target = Math.max(1, (user?.daily_goal_count || 1) * (evaluation?.multiplier || 1));
  const complete = logs.length > 0 && completed === logs.length;
  const pending = logs.find((l) => l.status !== 'completed');

  const setLogStatus = useCallback(
    async (log: DbReadingLog, checked: boolean) => {
      if (!user || !db) return;
      const now = new Date().toISOString();
      const next: DbReadingLog = {
        ...log,
        status: checked ? 'completed' : 'pending',
        completed_at: checked ? now : null,
        updated_at: now,
        sync_state: 'queued',
      };
      await db.reading_logs.put(next);
      const fresh = (await db.reading_logs.where('user_id').equals(user.id).toArray()) as DbReadingLog[];
      const todayLogs = fresh.filter((l) => l.target_date === today);
      setLogs(todayLogs);
      setAllLogs(fresh);
      const result = processCompletion({ user, logs: fresh, today });
      if (result.streakAdvanced) await updateUser(result.user);
      setNotice(checked ? 'Chapter marked complete.' : 'Chapter marked unread.');
      await refresh();
    },
    [user, db, today, updateUser, refresh],
  );

  const startNextBatch = useCallback(async () => {
    if (!user || !db || !today) return;
    const goal = user.daily_goal_count || 1;
    const { assigned, position } = advancePlan(user.plan_position || { book: 0, chapter: 1 }, goal);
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
        sync_state: 'queued' as const,
      })),
    );
    await updateUser({ plan_position: position });
    setNotice(`Next batch scheduled for ${scheduled}.`);
    await refresh();
  }, [user, db, today, updateUser, refresh]);

  if (loading || !user || !db) {
    return (
      <div className="app-shell">
        <TopBar title="Tracker" />
        <div className="empty">
          <div className="empty__icon"><Flame aria-hidden="true" /></div>
          <h3>Loading your tracker…</h3>
          <p className="small">Opening today’s chapters and streak.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <TopBar
        title="Tracker"
        subtitle={new Date(`${today}T12:00:00`).toLocaleDateString(undefined, {
          weekday: 'long',
          month: 'long',
          day: 'numeric',
        })}
        action={<span className="badge">{evaluation?.isCatchUp ? '2× Catch-up' : 'Daily reading'}</span>}
      />

      {evaluation?.isCatchUp && !complete ? (
        <div className="notice" style={{ marginBottom: 14 }}>
          <Target aria-hidden="true" size={18} />
          <span>
            You missed a previous day, so today’s target is 2× ({completed} of {target} done).
            Finish every chapter to protect your streak.
          </span>
        </div>
      ) : null}

      {notice ? (
        <div className="notice" style={{ marginBottom: 14 }} role="status">
          <span>{notice}</span>
          <button
            className="btn btn--ghost btn--sm"
            style={{ marginLeft: 'auto', minHeight: 34 }}
            onClick={() => setNotice(null)}
            aria-label="Dismiss message"
          >
            <RotateCcw size={16} />
          </button>
        </div>
      ) : null}

      <StreakHero
        streak={evaluation?.streak || 0}
        completed={completed}
        target={target}
        week={week}
        multiplier={evaluation?.multiplier || 1}
      />

      <div className="section-label">Today’s chapters · {logs.length}</div>

      <div className="path" role="list">
        {logs.map((log, i) => {
          const isDone = log.status === 'completed';
          const isNext = !isDone && i === logs.findIndex((l) => l.status !== 'completed');
          return (
            <div
              key={log.id}
              role="listitem"
              className={`path-step${isDone ? ' path-step--completed' : ''}${isNext ? ' path-step--active' : ''}`}
            >
              <div className="path-step__check" aria-hidden="true">
                {isDone ? <Check /> : <span style={{ fontSize: 18, fontWeight: 800 }}>{i + 1}</span>}
              </div>
              <div className="path-step__body">
                <div className="path-step__meta">
                  <span className="path-step__ref">{log.book_chapter_ref}</span>
                  {log.is_catchup ? <span className="badge badge--gold">2×</span> : null}
                  <span className="path-step__status">
                    {isDone ? 'Completed' : isNext ? 'Up next' : 'Upcoming'}
                  </span>
                </div>
                <div className="row" style={{ marginTop: 10, flexWrap: 'wrap' }}>
                  <button
                    className={`btn btn--sm ${isDone ? 'btn--secondary' : 'btn--primary'}`}
                    onClick={() => setLogStatus(log, !isDone)}
                    aria-pressed={isDone}
                  >
                    {isDone ? <RotateCcw size={16} /> : <Check size={16} />}
                    {isDone ? 'Mark undone' : 'Mark read'}
                  </button>
                  <Link
                    href={`/read/${encodeURIComponent(log.book_chapter_ref)}`}
                    className="btn btn--sm btn--secondary"
                  >
                    <BookOpenIcon /> Read
                    <ChevronRight size={16} />
                  </Link>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="row" style={{ marginTop: 18, gap: 10 }}>
        <Link href="/learns" className="btn btn--secondary grow">
          <PenLine aria-hidden="true" /> Learns Log
        </Link>
        <Link href={`/read/${encodeURIComponent(pending?.book_chapter_ref || logs[0]?.book_chapter_ref || 'Genesis 1')}`} className="btn btn--primary grow">
          <BookOpenIcon /> Open Current Chapter
        </Link>
      </div>

      {complete ? (
        <section className="card card__body animate-pop" style={{ marginTop: 18, borderColor: 'color-mix(in srgb, var(--emerald) 45%, var(--border))' }}>
          <div className="row" style={{ alignItems: 'flex-start', gap: 14 }}>
            <div className="streak-badge" aria-hidden="true" style={{ width: 54, height: 54, borderRadius: 18, background: 'var(--emerald)' }}>
              <Flame size={26} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <h2 style={{ fontSize: 18, fontWeight: 800 }}>Today is complete</h2>
              <p className="small muted">
                All chapters are marked read. Start tomorrow’s batch or return to your Learns.
              </p>
              <div className="row" style={{ marginTop: 12, flexWrap: 'wrap' }}>
                <button className="btn btn--primary btn--sm" onClick={startNextBatch}>
                  Start Next Batch
                  <ChevronRight size={16} />
                </button>
                <Link href="/learns" className="btn btn--secondary btn--sm">
                  View Learns Log
                </Link>
              </div>
            </div>
          </div>
        </section>
      ) : null}

      <div className="row small muted" style={{ marginTop: 22, justifyContent: 'center' }}>
        <Check size={15} aria-hidden="true" />
        <span>Changes save on this device and sync when online.</span>
      </div>

      <BottomNav />
    </div>
  );
}

function BookOpenIcon() {
  return <BookOpen size={16} aria-hidden="true" />;
}