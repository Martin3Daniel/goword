'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  BookOpen,
  Check,
  ChevronRight,
  Flame,
  PenLine,
  PartyPopper,
  RotateCcw,
  Sparkles,
  Target,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import {
  addDays,
  ensureToday,
  evaluateDay,
  localDateKey,
  processCompletion,
} from '@/services/streak';
import { advancePlan, refFor } from '@/services/books';
import { ensureCompiledNote } from '@/services/learns';
import { isCurrentGeneration, reconcilePlan } from '@/services/plan';
import type { DbReadingLog } from '@/db/local';
import { recordReadingLog } from '@/db/repositories';
import TopBar from '@/components/top-bar';
import BottomNav from '@/components/bottom-nav';
import StreakHero, { type WeekDay } from '@/components/streak-hero';

type Log = DbReadingLog;

function slugRange(range: string): string {
  return range.replace(/[^a-z0-9]+/gi, '-').toLowerCase().replace(/^-|-$/g, '');
}

export default function TodayPage() {
  const router = useRouter();
  const { user, db, updateUser } = useAuth();
  const [today, setToday] = useState('');
  const [logs, setLogs] = useState<Log[]>([]);
  const [allLogs, setAllLogs] = useState<Log[]>([]);
  const [evaluation, setEvaluation] = useState<{
    streak: number;
    multiplier: number;
    isCatchUp: boolean;
    streakWasReset: boolean;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!user || !db) return;
    setLoading(true);
    const tz = user.timezone || 'UTC';
    const todayKey = localDateKey(new Date(), tz);
    setToday(todayKey);

    const logs = await db.reading_logs.where('user_id').equals(user.id).toArray();
    const allToday = logs.filter((l) => l.target_date === todayKey);
    const currentToday = allToday.filter((log) =>
      isCurrentGeneration(log, user.planVersion ?? 1),
    );
    setAllLogs(logs);
    setLogs(currentToday.length ? currentToday : allToday);

    const ev = evaluateDay({ user, logs, today: todayKey });
    setEvaluation(ev);

    if (ev.streak !== (user.current_streak || 0)) {
      await updateUser({ current_streak: ev.streak });
    }

    const { user: nextUser, newLogs } = ensureToday({
      user,
      logs,
      today: todayKey,
      advancePlan,
    });
    if (newLogs.length) {
      for (const log of newLogs) {
        await recordReadingLog(db, {
          ...log,
          completed_at: null,
          id: `log-${user.id}-${log.target_date}-${log.book_chapter_ref}`,
          updated_at: new Date().toISOString(),
          sync_state: 'queued',
        });
      }
      await updateUser(nextUser);
      const fresh = await db.reading_logs.where('user_id').equals(user.id).toArray();
      const freshToday = fresh.filter((l) => l.target_date === todayKey);
      const freshCurrent = freshToday.filter((log) =>
        isCurrentGeneration(log, nextUser.planVersion ?? 1),
      );
      setAllLogs(fresh);
      setLogs(freshCurrent.length ? freshCurrent : freshToday);
    }
    setLoading(false);
  }, [user, db, updateUser]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const range = useMemo(() => {
    if (!logs.length) return '';
    if (logs.length === 1) return logs[0].book_chapter_ref;
    return `${logs[0].book_chapter_ref} \u2013 ${logs[logs.length - 1].book_chapter_ref}`;
  }, [logs]);

  const batchId = today ? `${today}-${slugRange(range)}` : '';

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
  const target = logs.length || (user?.daily_goal_count || 1) * (evaluation?.multiplier || 1);
  const activeLog = logs.find((l) => l.status !== 'completed');
  const complete = logs.length > 0 && completed === logs.length;
  const pct = target > 0 ? Math.min(100, Math.round((completed / target) * 100)) : 0;

  const setLogStatus = useCallback(
    async (log: Log, checked: boolean) => {
      if (!user || !db) return;
      const now = new Date().toISOString();
      const next: Log = {
        ...log,
        status: checked ? 'completed' : 'pending',
        completed_at: checked ? now : null,
        updated_at: now,
      };
      await recordReadingLog(db, next);
      const fresh = await db.reading_logs.where('user_id').equals(user.id).toArray();
      setAllLogs(fresh);
      setLogs(fresh.filter((l) => l.target_date === today));
      const result = processCompletion({ user, logs: fresh, today });
      if (result.streakAdvanced) await updateUser(result.user);
      if (checked && log.book_chapter_ref) {
        // Keep any compiled batch summary current when a Learns note exists.
        const batchNotes = await db.notes
          .where('batch_id')
          .equals(batchId)
          .toArray();
        if (batchNotes.some((n) => !n.is_compiled && n.filtered_text.trim())) {
          await ensureCompiledNote(db, {
            batchId,
            range,
            taskDate: today,
          });
        }
      }
      await refresh();
    },
    [user, db, batchId, range, today, updateUser, refresh],
  );

  const openRef = activeLog?.book_chapter_ref || logs[0]?.book_chapter_ref || '';

  const startNextBatch = useCallback(async () => {
    if (!user || !db || !today) return;
    const goal = user.daily_goal_count || 1;
    const { assigned, position } = advancePlan(user.plan_position || { book: 0, chapter: 1 }, goal);
    const scheduled = addDays(today, 1);
    for (const ref of assigned) {
      await recordReadingLog(db, {
        id: `log-ra-${user.id}-${scheduled}-${ref}`,
        user_id: user.id,
        target_date: scheduled,
        book_chapter_ref: ref,
        is_catchup: false,
        required_multiplier: 1,
        status: 'pending',
        completed_at: null,
        updated_at: new Date().toISOString(),
        sync_state: 'queued',
      });
    }
    await updateUser({ plan_position: position });
    setNotice(`Next batch scheduled for ${scheduled}.`);
    await refresh();
  }, [user, db, today, updateUser, refresh]);

  if (loading || !user || !db) {
    return (
      <div className="app-shell">
        <TopBar title="Today" />
        <div className="empty">
          <div className="empty__icon"><Flame aria-hidden="true" /></div>
          <h3>Opening your reading day…</h3>
          <p className="small">Loading today’s assignments and streak.</p>
        </div>
      </div>
    );
  }

  if (!logs.length) {
    const startBook = user.startBook ?? user.plan_position?.book ?? 0;
    const startChapter = user.startChapter ?? user.plan_position?.chapter ?? 1;
    const startRef = refFor(startBook, startChapter);
    const goal = user.daily_goal_count || 1;

    return (
      <div className="app-shell">
        <TopBar title="Today" subtitle="Begin your daily reading rhythm" />
        <section className="streak-hero">
          <div className="streak-hero__top">
            <div className="streak-badge" aria-hidden="true"><Flame /></div>
            <div className="streak-hero__titles">
              <h1>Your day is ready</h1>
              <p>Start with {startRef} and read {goal} {goal === 1 ? 'chapter' : 'chapters'} today.</p>
            </div>
            <div className="streak-hero__score">
              <strong>0</strong>
              <span>days</span>
            </div>
          </div>
        </section>

        <section className="card card__body" style={{ marginTop: 16 }}>
          <h2 style={{ fontSize: 17, fontWeight: 800, marginBottom: 4 }}>Daily plan</h2>
          <p className="small muted" style={{ marginBottom: 14 }}>
            Current start: {startRef} · {goal} {goal === 1 ? 'chapter' : 'chapters'} per day.
            You can change this in Settings.
          </p>
          <button
            className="btn btn--primary btn--block"
            onClick={async () => {
              const next = await reconcilePlan(
                db,
                {
                  ...user,
                  plan_position: { book: startBook, chapter: startChapter },
                },
                { today, startOverride: true },
              );
              await updateUser(next);
              await refresh();
            }}
          >
            <BookOpen aria-hidden="true" /> Start Today’s Reading
          </button>
        </section>

        <BottomNav />
      </div>
    );
  }

  return (
    <div className="app-shell">
      <TopBar
        title="Today"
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
            Completing all of it keeps your streak alive.
          </span>
        </div>
      ) : null}

      <StreakHero
        streak={evaluation?.streak || 0}
        completed={completed}
        target={target}
        week={week}
        multiplier={evaluation?.multiplier || 1}
      />

      <div className="section-label">Today’s journey · {range}</div>

      <div className="path" role="list">
        {logs.map((log, i) => {
          const isDone = log.status === 'completed';
          const isActive = !isDone && (activeLog?.id === log.id || i === logs.findIndex((l) => l.status !== 'completed'));
          const next = i === logs.findIndex((l) => l.status !== 'completed');
          return (
            <div
              key={log.id}
              role="listitem"
              className={`path-step${isDone ? ' path-step--completed' : ''}${isActive ? ' path-step--active' : ''}`}
            >
              <div className="path-step__check" aria-hidden="true">
                {isDone ? <Check /> : <span style={{ fontSize: 18, fontWeight: 800 }}>{i + 1}</span>}
              </div>
              <div className="path-step__body">
                <div className="path-step__meta">
                  <span className="path-step__ref">{log.book_chapter_ref}</span>
                  {log.is_catchup ? <span className="badge badge--gold">2×</span> : null}
                  <span className="path-step__status">
                    {isDone ? 'Completed' : next ? 'Up next' : 'Upcoming'}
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
                    className={`btn btn--sm ${isDone ? 'btn--secondary' : 'btn--secondary'}`}
                  >
                    <BookOpen size={16} /> {isDone ? 'Re-read' : 'Read'}
                    <ChevronRight size={16} />
                  </Link>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="row" style={{ marginTop: 18, gap: 10 }}>
        <Link
          href={`/read/${encodeURIComponent(openRef || 'Genesis 1')}`}
          className="btn btn--primary grow"
        >
          <BookOpen aria-hidden="true" /> Open Today’s Reading
        </Link>
        <Link
          href={`/learns?ref=${encodeURIComponent(activeLog?.book_chapter_ref || range || 'Genesis 1')}`}
          className="btn btn--secondary grow"
        >
          <PenLine aria-hidden="true" /> Write / Dictate Learn
        </Link>
      </div>

      {complete ? (
        <section className="card card__body animate-pop" style={{ marginTop: 18, borderColor: 'color-mix(in srgb, var(--emerald) 45%, var(--border))' }}>
          <div className="row" style={{ alignItems: 'flex-start', gap: 14 }}>
            <div className="streak-badge" aria-hidden="true" style={{ width: 54, height: 54, borderRadius: 18, background: 'var(--emerald)' }}>
              <PartyPopper size={26} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <h2 style={{ fontSize: 18, fontWeight: 800 }}>Batch completed</h2>
              <p className="small muted">
                {range} · {evaluation?.streak || 0} day streak. You’ve earned a milestone.
              </p>
              <div className="row" style={{ marginTop: 12, flexWrap: 'wrap' }}>
                <Link href="/learns" className="btn btn--primary btn--sm">
                  <Sparkles aria-hidden="true" /> View Compiled Learn Log
                </Link>
                <button className="btn btn--secondary btn--sm" onClick={startNextBatch}>
                  Start Next Batch
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {notice ? (
        <div className="notice" style={{ marginTop: 14 }} role="status">
          <span>{notice}</span>
          <button className="btn btn--ghost btn--sm" style={{ marginLeft: 'auto', minHeight: 34 }} onClick={() => setNotice(null)} aria-label="Dismiss">
            <RotateCcw size={16} />
          </button>
        </div>
      ) : null}

      <div className="row small muted" style={{ marginTop: 22, justifyContent: 'center' }}>
        <Flame size={15} aria-hidden="true" />
        <span>{pct}% of today’s goal · progress saves on this device</span>
      </div>

      <BottomNav />
    </div>
  );
}