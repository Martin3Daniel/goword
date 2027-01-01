'use client';

import { useCallback, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth-context';
import { localDateKey } from '@/services/streak';
import { allBooks } from '@/services/books';
import TopBar from '@/components/top-bar';
import BottomNav from '@/components/bottom-nav';

export default function SettingsPage() {
  const { user, db, updateUser } = useAuth();
  const [startPicker, setStartPicker] = useState(false);
  const [startBook, setStartBook] = useState<number | null>(null);
  const [startChapter, setStartChapter] = useState<number | null>(null);

  if (!user || !db) return null;

  const books = allBooks();
  const goalOptions = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

  const currentRef = refForDisplay(user.plan_position?.book ?? 0, user.plan_position?.chapter ?? 1);

  const handleGoalChange = useCallback(async (e: React.ChangeEvent<HTMLSelectElement>) => {
    await updateUser({ daily_goal_count: parseInt(e.target.value, 10) });
  }, [updateUser]);

  const handleThemeChange = useCallback(async (e: React.ChangeEvent<HTMLSelectElement>) => {
    await updateUser({ theme: e.target.value });
    document.documentElement.dataset.theme = e.target.value;
  }, [updateUser]);

  const handleFontChange = useCallback(async (e: React.ChangeEvent<HTMLSelectElement>) => {
    const v = parseFloat(e.target.value);
    await updateUser({ font_scale: v });
    document.documentElement.style.setProperty('--font-scale', String(v));
  }, [updateUser]);

  const handleTranslationChange = useCallback(async (e: React.ChangeEvent<HTMLSelectElement>) => {
    await updateUser({ translation: e.target.value });
  }, [updateUser]);

  const toggleStartPicker = useCallback(() => {
    setStartPicker(!startPicker);
    if (!startPicker) {
      setStartBook(user.plan_position?.book ?? 0);
      setStartChapter(user.plan_position?.chapter ?? 1);
    }
  }, [startPicker, user.plan_position]);

  const confirmStart = useCallback(async () => {
    const bookIdx = startBook ?? 0;
    const chapter = startChapter ?? 1;
    await updateUser({ plan_position: { book: bookIdx, chapter } });
    setStartPicker(false);
  }, [updateUser, startBook, startChapter]);

  const signout = useCallback(async () => {
    if (await db.sync_queue.count() > 0 && !confirm('You have unsynced entries. Sign out anyway?')) return;
    // local stub: just reload
    window.location.reload();
  }, [db]);

  return (
    <div style={{ maxWidth: 680, margin: '0 auto', paddingBottom: 90, minHeight: '100vh' }}>
      <TopBar title="Settings" />
      <div style={{ padding: '0 16px' }}>
        <div
          style={{
            padding: 16,
            borderRadius: 12,
            border: `1px solid var(--border, #ddd)`,
            background: 'var(--card, #fff)',
            marginBottom: 16,
          }}
        >
          <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 14, color: 'var(--ink, #2b241c)' }}>
            Preferences
          </div>
          <div style={{ marginBottom: 12 }}>
            <label style={{ display: 'block', fontSize: 12, color: 'var(--ink-soft, #5a4a3c)', fontWeight: 600, marginBottom: 4 }}>
              Theme
            </label>
            <select
              value={user.theme}
              onChange={handleThemeChange}
              style={{ padding: '8px 10px', fontSize: 13, borderRadius: 8, border: `1px solid var(--border, #ddd)` }}
            >
              <option value="system">System</option>
              <option value="light">Light (Parchment)</option>
              <option value="dark">Dark (Chocolate)</option>
            </select>
          </div>
          <div style={{ marginBottom: 12 }}>
            <label style={{ display: 'block', fontSize: 12, color: 'var(--ink-soft, #5a4a3c)', fontWeight: 600, marginBottom: 4 }}>
              Font size
            </label>
            <select
              value={String(user.font_scale)}
              onChange={handleFontChange}
              style={{ padding: '8px 10px', fontSize: 13, borderRadius: 8, border: `1px solid var(--border, #ddd)` }}
            >
              <option value="1">Small</option>
              <option value="1.25">Medium</option>
              <option value="1.5">Large</option>
            </select>
          </div>
          <div style={{ marginBottom: 12 }}>
            <label style={{ display: 'block', fontSize: 12, color: 'var(--ink-soft, #5a4a3c)', fontWeight: 600, marginBottom: 4 }}>
              Translation
            </label>
            <select
              value={user.translation}
              onChange={handleTranslationChange}
              style={{ padding: '8px 10px', fontSize: 13, borderRadius: 8, border: `1px solid var(--border, #ddd)` }}
            >
              <option value="kjv">King James Version (KJV)</option>
              <option value="web">World English Bible (WEB)</option>
            </select>
            <p style={{ marginTop: 6, fontSize: 12, color: 'var(--muted-foreground, #666)' }}>
              Stored locally; chapters load on first use and work offline after that.
            </p>
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 12, color: 'var(--ink-soft, #5a4a3c)', fontWeight: 600, marginBottom: 4 }}>
              Daily reading goal (chapters/day)
            </label>
            <select
              value={String(user.daily_goal_count)}
              onChange={handleGoalChange}
              style={{ padding: '8px 10px', fontSize: 13, borderRadius: 8, border: `1px solid var(--border, #ddd)` }}
            >
              {goalOptions.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
            <p style={{ marginTop: 6, fontSize: 12, color: 'var(--muted-foreground, #666)' }}>
              Applies to upcoming batches; does not reset completed progress.
            </p>
          </div>
        </div>

        <div
          style={{
            padding: 16,
            borderRadius: 12,
            border: `1px solid var(--border, #ddd)`,
            background: 'var(--card, #fff)',
            marginBottom: 16,
          }}
        >
          <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 10, color: 'var(--ink, #2b241c)' }}>
            Starting Point
          </div>
          <div style={{ marginBottom: 8 }}>
            <label style={{ fontSize: 12, color: 'var(--ink-soft, #5a4a3c)', fontWeight: 600 }}>
              Current plan starts at
            </label>
            <div style={{ fontFamily: 'var(--font-serif, Literata)', fontSize: 17, color: 'var(--accent, #8b4513)', marginTop: 4 }}>
              {currentRef}
            </div>
          </div>
          <button
            onClick={toggleStartPicker}
            style={{
              minHeight: 38,
              border: `1px solid var(--border, #ddd)`,
              background: 'transparent',
              color: 'var(--ink-soft, #5a4a3c)',
              borderRadius: 8,
              fontWeight: 600,
              cursor: 'pointer',
              padding: '0 14px',
              width: '100%',
            }}
          >
            Change Starting Book & Chapter
          </button>
        </div>

        {startPicker && (
          <div
            style={{
              padding: 16,
              borderRadius: 12,
              border: `1px solid var(--border, #ddd)`,
              background: 'var(--card, #fff)',
              marginBottom: 16,
            }}
          >
            <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 10, color: 'var(--ink, #2b241c)' }}>
              Starting Point
            </div>
            <div style={{ marginBottom: 10 }}>
              <label style={{ display: 'block', fontSize: 12, color: 'var(--ink-soft, #5a4a3c)', fontWeight: 600, marginBottom: 4 }}>
                Start at book
              </label>
              <select
                value={String(startBook)}
                onChange={(e) => {
                  setStartBook(parseInt(e.target.value, 10));
                  const bc = books[startBook ?? 0].chapters;
                  if ((startChapter ?? 1) > bc) setStartChapter(bc);
                }}
                style={{ padding: '8px 10px', fontSize: 13, borderRadius: 8, border: `1px solid var(--border, #ddd)` }}
              >
                {books.map((b, i) => (
                  <option key={i} value={i}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div style={{ marginBottom: 10 }}>
              <label style={{ display: 'block', fontSize: 12, color: 'var(--ink-soft, #5a4a3c)', fontWeight: 600, marginBottom: 4 }}>
                Chapter
              </label>
              <select
                value={String(startChapter)}
                onChange={(e) => setStartChapter(parseInt(e.target.value, 10))}
                style={{ padding: '8px 10px', fontSize: 13, borderRadius: 8, border: `1px solid var(--border, #ddd)` }}
              >
                {Array.from({ length: books[startBook ?? 0].chapters }, (_, i) => i + 1).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
              <button
                onClick={confirmStart}
                style={{
                  flex: 1,
                  minHeight: 38,
                  background: 'var(--accent, #8b4513)',
                  color: '#fff',
                  border: 'none',
                  borderRadius: 8,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Set Starting Point
              </button>
              <button
                onClick={toggleStartPicker}
                style={{
                  flex: 1,
                  minHeight: 38,
                  border: `1px solid var(--border, #ddd)`,
                  background: 'transparent',
                  color: 'var(--ink-soft, #5a4a3c)',
                  borderRadius: 8,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        <div
          style={{
            padding: 16,
            borderRadius: 12,
            border: `1px solid var(--border, #ddd)`,
            background: 'var(--card, #fff)',
            marginBottom: 16,
          }}
        >
          <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 10, color: 'var(--ink, #2b241c)' }}>
            Account
          </div>
          <p style={{ fontSize: 13, color: 'var(--ink-soft, #5a4a3c)', marginBottom: 10 }}>
            Signed in locally. Your data stays on this device.
          </p>
          <button
            onClick={signout}
            style={{
              minHeight: 38,
              background: 'transparent',
              color: 'var(--destructive, #dc2626)',
              border: `1px solid var(--border, #ddd)`,
              borderRadius: 8,
              fontWeight: 600,
              cursor: 'pointer',
              padding: '0 14px',
              width: '100%',
            }}
          >
            Sign Out
          </button>
        </div>

        <p style={{ fontSize: 12, color: 'var(--muted-foreground, #666)', textAlign: 'center', marginTop: 16 }}>
          GoWord · Local-first Bible reading
        </p>
      </div>
      <BottomNav active="Settings" />
    </div>
  );
}

function refForDisplay(bookIdx: number, chapter: number): string {
  const books = allBooks();
  const b = books[bookIdx];
  return b ? `${b.name} ${chapter}` : `Book ${bookIdx + 1} ${chapter}`;
}
