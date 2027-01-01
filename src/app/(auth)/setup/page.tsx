'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BookOpen, Check, Flame, Sparkles } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { allBooks } from '@/services/books';

type Translation = 'kjv' | 'web';
type Theme = 'light' | 'dark' | 'system';

export default function SetupPage() {
  const router = useRouter();
  const { user, loading, updatePlan } = useAuth();
  const books = allBooks();
  const [editMode, setEditMode] = useState(false);
  const [goal, setGoal] = useState(1);
  const [book, setBook] = useState(0);
  const [chapter, setChapter] = useState(1);
  const [translation, setTranslation] = useState<Translation>('kjv');
  const [fontScale, setFontScale] = useState(1);
  const [theme, setTheme] = useState<Theme>('system');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setEditMode(new URLSearchParams(window.location.search).get('edit') === '1');
  }, []);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace('/login');
      return;
    }
    setGoal(user.daily_goal_count || 1);
    setBook(user.startBook ?? user.plan_position?.book ?? 0);
    setChapter(user.startChapter ?? user.plan_position?.chapter ?? 1);
    setTranslation(user.translation as Translation);
    setFontScale(user.font_scale);
    setTheme((user.theme as Theme) ?? 'system');
  }, [loading, router, user]);

  if (loading) {
    return (
      <main className="auth-shell">
        <div className="auth-card auth-card--center">
          <Sparkles className="spin" aria-hidden="true" size={28} />
          <p className="small muted">Opening your reading setup…</p>
        </div>
      </main>
    );
  }

  if (!user) return null;

  const showForm = editMode || !user.onboarded_at;

  if (!showForm) {
    return (
      <main className="auth-shell">
        <div className="auth-card">
          <div className="setup-head">
            <span className="setup-icon">
              <Check aria-hidden="true" size={22} />
            </span>
            <div>
              <h1>You’re all set</h1>
              <p>Your reading plan is ready when you are.</p>
            </div>
          </div>
          <Link href="/today" className="btn btn--primary btn--block" style={{ marginTop: 20 }}>
            <BookOpen aria-hidden="true" />
            Open Today
          </Link>
          <Link
            href="/setup?edit=1"
            className="btn btn--secondary btn--block"
            style={{ marginTop: 10 }}
          >
            Edit setup
          </Link>
        </div>
      </main>
    );
  }

  const chapterCount = books[book]?.chapters ?? 1;

  async function finish() {
    setSaving(true);
    setError(null);
    try {
      await updatePlan({
        startBook: book,
        startChapter: chapter,
        dailyGoal: goal,
        translation,
        fontScale,
        theme,
        markComplete: true,
      });
      router.replace('/today');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your reading setup.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="auth-shell">
      <div className="auth-card auth-card--wide">
        <div className="setup-head">
          <span className="setup-icon">
            <Flame aria-hidden="true" size={22} />
          </span>
          <div>
            <h1>{editMode ? 'Update your reading' : 'Set up your reading'}</h1>
            <p>Choose a starting point and how many chapters you want each day.</p>
          </div>
        </div>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            void finish();
          }}
        >
          <div className="setup-grid">
            <div className="field">
              <label className="field__label" htmlFor="setup-goal">
                Daily goal
              </label>
              <select
                id="setup-goal"
                className="select"
                value={String(goal)}
                onChange={(event) => setGoal(Number(event.target.value))}
              >
                {Array.from({ length: 10 }, (_, index) => index + 1).map((value) => (
                  <option key={value} value={value}>
                    {value} {value === 1 ? 'chapter' : 'chapters'}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label className="field__label" htmlFor="setup-translation">
                Translation
              </label>
              <select
                id="setup-translation"
                className="select"
                value={translation}
                onChange={(event) => setTranslation(event.target.value as Translation)}
              >
                <option value="kjv">King James Version</option>
                <option value="web">World English Bible</option>
              </select>
            </div>

            <div className="field">
              <label className="field__label" htmlFor="setup-font">
                Font size
              </label>
              <select
                id="setup-font"
                className="select"
                value={String(fontScale)}
                onChange={(event) => setFontScale(Number(event.target.value))}
              >
                <option value="1">Small</option>
                <option value="1.25">Medium</option>
                <option value="1.5">Large</option>
              </select>
            </div>

            <div className="field">
              <label className="field__label" htmlFor="setup-theme">
                Theme
              </label>
              <select
                id="setup-theme"
                className="select"
                value={theme}
                onChange={(event) => setTheme(event.target.value as Theme)}
              >
                <option value="system">System</option>
                <option value="light">Light · Parchment</option>
                <option value="dark">Dark · Obsidian</option>
              </select>
            </div>

            <div className="field">
              <label className="field__label" htmlFor="setup-book">
                Start at book
              </label>
              <select
                id="setup-book"
                className="select"
                value={String(book)}
                onChange={(event) => {
                  const nextBook = Number(event.target.value);
                  setBook(nextBook);
                  setChapter((current) =>
                    Math.min(current || 1, books[nextBook]?.chapters ?? 1),
                  );
                }}
              >
                {books.map((item, index) => (
                  <option key={item.name} value={index}>
                    {item.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label className="field__label" htmlFor="setup-chapter">
                Chapter
              </label>
              <select
                id="setup-chapter"
                className="select"
                value={String(chapter)}
                onChange={(event) => setChapter(Number(event.target.value))}
              >
                {Array.from({ length: chapterCount }, (_, index) => index + 1).map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="setup-actions">
            <button type="submit" className="btn btn--primary btn--block" disabled={saving}>
              <Sparkles aria-hidden="true" />
              {saving ? 'Saving…' : user.onboarded_at ? 'Save and open Today' : 'Continue to Today'}
            </button>
          </div>

          {error ? (
            <div className="notice setup-error" role="alert">
              {error}
            </div>
          ) : null}
        </form>

        <p className="setup-note">
          You can change these any time in Settings. New chapters start tomorrow.
        </p>
      </div>
    </main>
  );
}