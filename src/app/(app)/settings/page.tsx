'use client';

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  BookOpen,
  Download,
  HardDriveDownload,
  Palette,
  RefreshCw,
  RotateCcw,
  Smartphone,
  Sparkles,
  Type,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import {
  applyPendingUpdate,
  checkForUpdates,
  getNativeVersion,
  isNative,
} from '@/lib/ota';
import { allBooks } from '@/services/books';
import TopBar from '@/components/top-bar';
import BottomNav from '@/components/bottom-nav';

const subscribeToNative = () => () => {};
const getNativeSnapshot = () => isNative();
const getServerNativeSnapshot = () => false;

export default function SettingsPage() {
  const { user, db, updatePlan, pendingCount, signOut } = useAuth();
  const router = useRouter();
  const [picker, setPicker] = useState(false);
  const [startBook, setStartBook] = useState<number | null>(null);
  const [startChapter, setStartChapter] = useState<number | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [otaVersion, setOtaVersion] = useState('');
  const [otaState, setOtaState] = useState<'idle' | 'checking' | 'ready' | 'up-to-date' | 'error'>('idle');
  const [otaBusy, setOtaBusy] = useState(false);
  const native = useSyncExternalStore(
    subscribeToNative,
    getNativeSnapshot,
    getServerNativeSnapshot,
  );

  useEffect(() => {
    if (!native) return;
    getNativeVersion().then((version) => setOtaVersion(version));
  }, [native]);

  const runOtaCheck = useCallback(async () => {
    setOtaBusy(true);
    setOtaState('checking');
    try {
      const result = await checkForUpdates();
      if (result.state === 'ready') {
        setOtaState('ready');
        setNotice(
          `Update ${result.update?.version ?? ''} downloaded. Restart GoWord to apply it.`,
        );
      } else if (result.state === 'up-to-date') {
        setOtaState('up-to-date');
        setNotice('You are on the latest version.');
      } else if (result.state === 'web') {
        setOtaState('idle');
        setNotice('OTA updates are available in the Android app.');
      } else {
        setOtaState('error');
        setNotice('Could not check for updates. Try again when you have a connection.');
      }
    } finally {
      setOtaBusy(false);
    }
  }, []);

  const restartOta = useCallback(async () => {
    const applied = await applyPendingUpdate();
    if (!applied) setNotice('No downloaded update is waiting. Check for updates again.');
  }, []);

  const books = allBooks();
  const goalOptions = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

  const handleGoalChange = useCallback(
    async (value: string) => {
      const saved = await updatePlan({ dailyGoal: parseInt(value, 10) });
      setNotice(
        `Daily goal updated to ${saved.daily_goal_count} chapters/day. Today's batch was regenerated; completed history and Learns were kept.`,
      );
    },
    [updatePlan],
  );

  const handleThemeChange = useCallback(
    async (value: string) => {
      await updatePlan({ theme: value as 'light' | 'dark' | 'system' });
    },
    [updatePlan],
  );

  const handleFontChange = useCallback(
    async (value: string) => {
      const scale = parseFloat(value);
      await updatePlan({ fontScale: scale });
      if (typeof document !== 'undefined') {
        document.documentElement.style.setProperty('--font-scale', String(scale));
      }
    },
    [updatePlan],
  );

  const handleTranslationChange = useCallback(
    async (value: string) => {
      await updatePlan({ translation: value as 'kjv' | 'web' });
    },
    [updatePlan],
  );

  const togglePicker = useCallback(() => {
    setPicker((open) => {
      if (!open) {
        setStartBook(user?.startBook ?? user?.plan_position?.book ?? 0);
        setStartChapter(user?.startChapter ?? user?.plan_position?.chapter ?? 1);
      }
      return !open;
    });
  }, [user?.startBook, user?.startChapter, user?.plan_position]);

  const confirmStart = useCallback(async () => {
    if (startBook === null || startChapter === null) return;
    await updatePlan({ startBook, startChapter });
    setPicker(false);
    setNotice(
      `Starting point updated to ${refForDisplay(startBook, startChapter)}. Today's batch was regenerated; completed history and Learns were kept.`,
    );
  }, [updatePlan, startBook, startChapter]);

  const signout = useCallback(async () => {
    if (pendingCount > 0 && !window.confirm('You have unsynced entries. Clear them and sign out?')) return;
    setSigningOut(true);
    const result = await signOut(pendingCount > 0 ? { clearQueue: true } : {});
    if (!result.ok) {
      setSigningOut(false);
      window.alert(result.message ?? 'Could not sign out.');
      return;
    }
    router.replace('/login');
  }, [pendingCount, signOut, router]);

  if (!user || !db) return null;

  const currentStartBook = user.startBook ?? user.plan_position?.book ?? 0;
  const currentStartChapter = user.startChapter ?? user.plan_position?.chapter ?? 1;
  const currentRef = refForDisplay(currentStartBook, currentStartChapter);

  return (
    <div className="app-shell">
      <TopBar
        title="Settings"
        subtitle="Make GoWord fit your reading rhythm."
        action={<span className="badge">Local-first</span>}
      />

      {notice ? (
        <div className="notice" style={{ marginTop: 14 }} role="status">
          <span>{notice}</span>
          <Link href="/today" className="btn btn--ghost btn--sm" style={{ marginLeft: 'auto' }}>
            Open Today
          </Link>
        </div>
      ) : null}

      <section className="card card__body" style={{ marginBottom: 18 }}>
        <div className="card__head">
          <div>
            <h2 className="card__title">Preferences</h2>
            <p className="card__meta">Theme, reading size, translation, and daily goal.</p>
          </div>
          <Palette size={20} aria-hidden="true" style={{ color: 'var(--muted)' }} />
        </div>

        <div className="field">
          <label className="field__label" htmlFor="theme">
            Theme
          </label>
          <select
            id="theme"
            className="select"
            value={user.theme}
            onChange={(e) => handleThemeChange(e.target.value)}
          >
            <option value="system">System</option>
            <option value="light">Light · Parchment</option>
            <option value="dark">Dark · Obsidian</option>
          </select>
        </div>

        <div className="field">
          <label className="field__label" htmlFor="font">
            Reader font size
          </label>
          <select
            id="font"
            className="select"
            value={String(user.font_scale)}
            onChange={(e) => handleFontChange(e.target.value)}
          >
            <option value="1">Small</option>
            <option value="1.25">Medium</option>
            <option value="1.5">Large</option>
          </select>
        </div>

        <div className="field">
          <label className="field__label" htmlFor="translation">
            Translation
          </label>
          <select
            id="translation"
            className="select"
            value={user.translation}
            onChange={(e) => handleTranslationChange(e.target.value)}
          >
            <option value="kjv">King James Version (KJV)</option>
            <option value="web">World English Bible (WEB)</option>
          </select>
          <p className="small muted" style={{ marginTop: 6, marginBottom: 0 }}>
            KJV loads from bundled data; WEB loads online and falls back to KJV when offline.
          </p>
        </div>

        <div className="field" style={{ marginBottom: 0 }}>
          <label className="field__label" htmlFor="goal">
            Daily reading goal
          </label>
          <select
            id="goal"
            className="select"
            value={String(user.daily_goal_count)}
            onChange={(e) => handleGoalChange(e.target.value)}
          >
            {goalOptions.map((v) => (
              <option key={v} value={v}>
                {v} {v === 1 ? 'chapter' : 'chapters'} per day
              </option>
            ))}
          </select>
          <p className="small muted" style={{ marginTop: 6, marginBottom: 0 }}>
            Applies to upcoming batches; completed progress is not reset.
          </p>
        </div>
      </section>

      <section className="card card__body" style={{ marginBottom: 18 }}>
        <div className="card__head">
          <div>
            <h2 className="card__title">Starting point</h2>
            <p className="card__meta">Where the reading plan begins.</p>
          </div>
          <BookOpen size={20} aria-hidden="true" style={{ color: 'var(--muted)' }} />
        </div>

        <div className="row" style={{ alignItems: 'baseline', gap: 10 }}>
          <span className="tiny muted">Current plan starts at</span>
          <strong style={{ fontFamily: 'var(--font-serif)', fontSize: 17, color: 'var(--accent)' }}>
            {currentRef}
          </strong>
        </div>
        <Link
          href="/setup?edit=1"
          className="small"
          style={{ color: 'var(--accent)', textDecoration: 'underline' }}
        >
          Run full setup (goal, translation, font, theme)
        </Link>

        <button
          className="btn btn--secondary btn--block"
          style={{ marginTop: 14 }}
          onClick={togglePicker}
          aria-expanded={picker}
        >
          <RotateCcw size={16} aria-hidden="true" />
          {picker ? 'Close starting point' : 'Change starting book & chapter'}
        </button>

        {picker ? (
          <div style={{ marginTop: 16, paddingTop: 16, borderTop: '1px solid var(--border)' }}>
            <div className="field">
              <label className="field__label" htmlFor="start-book">
                Start at book
              </label>
              <select
                id="start-book"
                className="select"
                value={String(startBook ?? 0)}
                onChange={(e) => {
                  const index = parseInt(e.target.value, 10);
                  setStartBook(index);
                  const chapterCount = books[index]?.chapters ?? 1;
                  setStartChapter((current) => ((current ?? 1) > chapterCount ? chapterCount : current ?? 1));
                }}
              >
                {books.map((b, i) => (
                  <option key={b.name} value={i}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label className="field__label" htmlFor="start-chapter">
                Chapter
              </label>
              <select
                id="start-chapter"
                className="select"
                value={String(startChapter ?? 1)}
                onChange={(e) => setStartChapter(parseInt(e.target.value, 10))}
              >
                {Array.from({ length: books[startBook ?? 0]?.chapters ?? 1 }, (_, i) => i + 1).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="row" style={{ gap: 10, marginTop: 4 }}>
              <button className="btn btn--primary grow" onClick={confirmStart}>
                <Sparkles size={16} aria-hidden="true" /> Set starting point
              </button>
              <button className="btn btn--secondary" onClick={togglePicker}>
                Cancel
              </button>
            </div>
          </div>
        ) : null}
      </section>

      <section className="card card__body" style={{ marginBottom: 18 }}>
        <div className="card__head">
          <div>
            <h2 className="card__title">Updates & install</h2>
            <p className="card__meta">
              {native
                ? 'Get the latest web bundle without visiting the store.'
                : 'Download the Android app, then enable in-app updates.'}
            </p>
          </div>
          <Smartphone size={20} aria-hidden="true" style={{ color: 'var(--muted)' }} />
        </div>

        <div className="row" style={{ gap: 10, alignItems: 'center' }}>
          <span className="tiny muted">Current app version</span>
          <strong style={{ fontSize: 14 }}>
            {native ? otaVersion || '—' : 'Web build'}
          </strong>
        </div>

        {native ? (
          <button
            type="button"
            className="btn btn--secondary btn--block"
            style={{ marginTop: 14 }}
            onClick={runOtaCheck}
            disabled={otaBusy}
          >
            <RefreshCw size={16} aria-hidden="true" />
            {otaBusy ? 'Checking…' : otaState === 'ready' ? 'Update downloaded — restart' : 'Check for updates'}
          </button>
        ) : (
          <a
            href="/downloads/goword-latest.apk"
            download
            className="btn btn--primary btn--block"
            style={{ marginTop: 14 }}
          >
            <Download size={16} aria-hidden="true" />
            Download Android APK
          </a>
        )}

        {native && otaState === 'ready' ? (
          <button
            type="button"
            className="btn btn--ghost btn--block"
            style={{ marginTop: 10 }}
            onClick={restartOta}
          >
            Restart GoWord to apply update
          </button>
        ) : null}

        <p className="small muted" style={{ marginTop: 12, marginBottom: 0 }}>
          {native
            ? 'Updates are checked from the app’s hosted bundle list. Your local reading data is never overwritten by a web bundle.'
            : 'The APK is the installed app shell. In the Android app, use “Check for updates” to pull new web bundles.'}
        </p>
      </section>

      <section className="card card__body" style={{ marginBottom: 18 }}>
        <div className="card__head">
          <div>
            <h2 className="card__title">Data & account</h2>
            <p className="card__meta">Your reading and Learns stay on this device first.</p>
          </div>
          <HardDriveDownload size={20} aria-hidden="true" style={{ color: 'var(--muted)' }} />
        </div>

        <div className="row" style={{ gap: 10, alignItems: 'flex-start' }}>
          <Type size={18} aria-hidden="true" style={{ color: 'var(--muted)', marginTop: 2 }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <p className="small" style={{ margin: 0 }}>
              Signed in locally. Changes are queued for sync and available offline after chapters are cached.
            </p>
          </div>
        </div>

        <button
          className="btn btn--secondary btn--block"
          style={{ marginTop: 14, color: 'var(--destructive)', borderColor: 'color-mix(in srgb, var(--destructive) 35%, var(--border))' }}
          onClick={signout}
          disabled={signingOut}
        >
          <RotateCcw size={16} aria-hidden="true" />
          {signingOut ? 'Signing out…' : 'Sign out'}
        </button>
      </section>

      <p className="small muted" style={{ textAlign: 'center', marginTop: 18, marginBottom: 0 }}>
        GoWord · Local-first Bible reading & reflection
      </p>

      <BottomNav />
    </div>
  );
}

function refForDisplay(bookIdx: number, chapter: number): string {
  const books = allBooks();
  const b = books[bookIdx];
  return b ? `${b.name} ${chapter}` : `Book ${bookIdx + 1} ${chapter}`;
}