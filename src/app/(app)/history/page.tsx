'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { localDateKey } from '@/services/streak';
import TopBar from '@/components/top-bar';
import BottomNav from '@/components/bottom-nav';

export default function HistoryPage() {
  const { user, db } = useAuth();
  const [days, setDays] = useState<Array<{ date: string; logs: any[] }>>([]);
  const [pending, setPending] = useState(0);
  const [lastSync, setLastSync] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!user || !db) return;
    setLoading(true);
    const allLogs = await db.reading_logs
      .where('user_id')
      .equals(user.id)
      .toArray();
    const byDay: Record<string, any[]> = {};
    for (const l of allLogs) {
      if (!byDay[l.target_date]) byDay[l.target_date] = [];
      byDay[l.target_date].push(l);
    }
    const sorted = Object.keys(byDay)
      .sort()
      .reverse()
      .map((d) => ({ date: d, logs: byDay[d] }));
    setDays(sorted);
    setPending(await db.sync_queue.count());
    setLastSync(null);
    setLoading(false);
  }, [user, db]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading || !user || !db) return null;

  return (
    <div style={{ maxWidth: 680, margin: '0 auto', paddingBottom: 90, minHeight: '100vh' }}>
      <TopBar title="History" />
      <div style={{ padding: '0 16px' }}>
        <div
          style={{
            padding: 14,
            borderRadius: 12,
            border: `1px solid var(--border, #ddd)`,
            background: 'var(--card, #fff)',
            marginBottom: 16,
          }}
        >
          <div style={{ fontSize: 11, color: 'var(--muted-foreground, #666)', textTransform: 'uppercase', letterSpacing: '0.5px', fontWeight: 600, marginBottom: 8 }}>
            Sync Status
          </div>
          <div style={{ display: 'flex', gap: 16, fontSize: 13 }}>
            <div>
              <div style={{ color: 'var(--ink-soft, #5a4a3c)', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.3px' }}>
                Pending items
              </div>
              <div style={{ fontWeight: 700, color: 'var(--accent, #8b4513)', fontSize: 15 }}>
                {pending}
              </div>
            </div>
            <div>
              <div style={{ color: 'var(--ink-soft, #5a4a3c)', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.3px' }}>
                Last sync
              </div>
              <div style={{ fontWeight: 700, color: 'var(--accent, #8b4513)', fontSize: 15 }}>
                {lastSync ? new Date(lastSync).toLocaleString() : 'Never'}
              </div>
            </div>
          </div>
        </div>

        {!days.length ? (
          <div style={{ padding: 24, color: 'var(--muted-foreground, #666)', textAlign: 'center' }}>
            No history yet. Complete a chapter or save a Learn note.
          </div>
        ) : (
          <>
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
              return (
                <div
                  key={day.date}
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    border: `1px solid var(--border, #ddd)`,
                    background: 'var(--card, #fff)',
                    marginBottom: 10,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8 }}>
                    <span style={{ fontWeight: 700, color: 'var(--ink, #2b241c)' }}>
                      {day.date}
                    </span>
                    <span style={{ fontSize: 11, color: 'var(--muted-foreground, #666)' }}>
                      {range} · {allDone ? 'Completed' : 'In progress'}
                    </span>
                  </div>
                  <div style={{ marginBottom: 8 }}>
                    {day.logs.map((l) => (
                      <div
                        key={l.id}
                        style={{
                          padding: '6px 10px',
                          borderRadius: 8,
                          border: `1px solid var(--border, #ddd)`,
                          background: l.status === 'completed' ? 'var(--muted, #f3e8dc)' : 'var(--surface, #f5efe6)',
                          marginBottom: 4,
                          fontSize: 13,
                          color: l.status === 'completed' ? 'var(--ink, #2b241c)' : 'var(--ink-soft, #5a4a3c)',
                          textDecoration: l.status === 'completed' ? 'line-through' : 'none',
                        }}
                      >
                        {l.book_chapter_ref} · {l.status === 'completed' ? 'Completed' : 'Pending'}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </>
        )}
      </div>
      <BottomNav active="History" />
    </div>
  );
}
