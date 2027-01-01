'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Check,
  ChevronRight,
  CloudOff,
  HardDriveDownload,
  PenLine,
  RotateCcw,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { batchIdFor } from '@/services/learns';
import type { DbReadingLog } from '@/db/local';
import TopBar from '@/components/top-bar';
import BottomNav from '@/components/bottom-nav';

type Day = { date: string; logs: DbReadingLog[] };

export default function HistoryPage() {
  const { user, db } = useAuth();
  const [days, setDays] = useState<Day[]>([]);
  const [pending, setPending] = useState(0);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user || !db) return;
    setLoading(true);
    const allLogs = (await db.reading_logs.where('user_id').equals(user.id).toArray()) as DbReadingLog[];
    const byDay: Record<string, DbReadingLog[]> = {};
    for (const l of allLogs) {
      if (!byDay[l.target_date]) byDay[l.target_date] = [];
      byDay[l.target_date].push(l);
    }
    setDays(
      Object.keys(byDay)
        .sort()
        .reverse()
        .map((date) => ({ date, logs: byDay[date] })),
    );
    setPending(await db.sync_queue.count());
    setLoading(false);
  }, [user, db]);

  useEffect(() => {
    load();
  }, [load]);

  const totals = useMemo(() => {
    const completed = days.reduce(
      (sum, day) => sum + day.logs.filter((l) => l.status === 'completed').length,
      0,
    );
    const daysDone = days.filter(
      (day) => day.logs.length > 0 && day.logs.every((l) => l.status === 'completed'),
    ).length;
    return { completed, daysDone };
  }, [days]);

  if (loading || !user || !db) {
    return (
      <div className="app-shell">
        <TopBar title="History" />
        <div className="empty">
          <div className="empty__icon"><HardDriveDownload aria-hidden="true" /></div>
          <h3>Opening your history…</h3>
          <p className="small">Collecting every reading day.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <TopBar
        title="History"
        subtitle="Every reading day, in order."
        action={<span className="badge">{days.length} {days.length === 1 ? 'day' : 'days'}</span>}
      />

      <section className="card card__body" style={{ marginBottom: 18 }}>
        <div className="card__head">
          <div>
            <h2 className="card__title">Sync & storage</h2>
            <p className="card__meta">Local-first reading data, with a pending queue for sync.</p>
          </div>
          <CloudOff size={20} aria-hidden="true" style={{ color: 'var(--muted)' }} />
        </div>
        <div className="row" style={{ gap: 24, flexWrap: 'wrap' }}>
          <div>
            <div className="tiny muted">Pending sync</div>
            <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--accent)' }}>{pending}</div>
          </div>
          <div>
            <div className="tiny muted">Chapters completed</div>
            <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--accent)' }}>{totals.completed}</div>
          </div>
          <div>
            <div className="tiny muted">Complete days</div>
            <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--accent)' }}>{totals.daysDone}</div>
          </div>
        </div>
        <p className="small muted" style={{ marginTop: 12, marginBottom: 0 }}>
          {pending > 0
            ? `${pending} change${pending === 1 ? '' : 's'} waiting to sync. Your data is saved on this device either way.`
            : 'All local changes are synced or queued for the next sync. Last sync: this device.'}
        </p>
      </section>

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

      {days.length === 0 ? (
        <div className="empty">
          <div className="empty__icon"><PenLine aria-hidden="true" /></div>
          <h3>No history yet</h3>
          <p className="small">
            Complete a chapter or save a Learn, and your reading days will appear here.
          </p>
          <Link href="/today" className="btn btn--primary" style={{ marginTop: 14 }}>
            Open Today’s Reading
          </Link>
        </div>
      ) : (
        <div className="stack">
          {days.map((day) => {
            const completed = day.logs.filter((l) => l.status === 'completed').length;
            const allDone = day.logs.length > 0 && completed === day.logs.length;
            const refs = day.logs.map((l) => l.book_chapter_ref);
            const range =
              refs.length === 0
                ? 'Unknown'
                : refs.length === 1
                  ? refs[0]
                  : `${refs[0]} \u2013 ${refs[refs.length - 1]}`;
            const batchId = batchIdFor(day.date, range);
            const label = new Date(`${day.date}T12:00:00`).toLocaleDateString(undefined, {
              weekday: 'long',
              month: 'long',
              day: 'numeric',
            });
            return (
              <section key={day.date} className="card card__body">
                <div className="row row--between" style={{ alignItems: 'flex-start', gap: 12 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 11, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.08em', fontWeight: 700 }}>
                      {label}
                    </div>
                    <h2 style={{ fontSize: 17, fontWeight: 800, margin: '2px 0 4px' }}>{range}</h2>
                    <p className="small muted" style={{ margin: 0 }}>
                      {completed} of {day.logs.length} chapters completed
                    </p>
                  </div>
                  <div className="row" style={{ gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                    <span className={`badge ${allDone ? 'badge--gold' : ''}`}>
                      {allDone ? <Check size={14} aria-hidden="true" /> : null}
                      {allDone ? 'Completed' : 'In progress'}
                    </span>
                    <Link
                      href={`/learns?batch=${encodeURIComponent(batchId)}`}
                      className="btn btn--secondary btn--sm"
                    >
                      <PenLine size={16} aria-hidden="true" /> Learn Log
                      <ChevronRight size={16} />
                    </Link>
                  </div>
                </div>

                <div className="learn-list" style={{ marginTop: 14 }}>
                  {day.logs.map((log) => {
                    const done = log.status === 'completed';
                    return (
                      <div key={log.id} className="learn-card">
                        <div className="learn-card__main">
                          <div className="learn-card__text">
                            <strong>{log.book_chapter_ref}</strong>
                            <span className="small muted">
                              {done ? 'Completed' : log.is_catchup ? 'Catch-up pending' : 'Pending'}
                            </span>
                          </div>
                          <div className="learn-card__actions">
                            <Link
                              href={`/read/${encodeURIComponent(log.book_chapter_ref)}`}
                              className="btn btn--secondary btn--sm"
                            >
                              Read
                            </Link>
                            <button
                              className={`btn btn--sm ${done ? 'btn--secondary' : 'btn--primary'}`}
                              onClick={async () => {
                                const now = new Date().toISOString();
                                const updated: DbReadingLog = {
                                  ...log,
                                  status: done ? 'pending' : 'completed',
                                  completed_at: done ? null : now,
                                  updated_at: now,
                                  sync_state: 'queued',
                                };
                                await db.reading_logs.put(updated);
                                await load();
                              }}
                              aria-pressed={done}
                            >
                              {done ? <RotateCcw size={16} /> : <Check size={16} />}
                              {done ? 'Undo' : 'Mark read'}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      <div className="row small muted" style={{ marginTop: 22, justifyContent: 'center' }}>
        <HardDriveDownload size={15} aria-hidden="true" />
        <span>Reading history stays on this device.</span>
      </div>

      <BottomNav />
    </div>
  );
}

function BookOpenIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
      <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
    </svg>
  );
}