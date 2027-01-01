'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  BookOpen,
  Check,
  Loader2,
  PenLine,
  RotateCcw,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import {
  BIBLE_TRANSLATIONS,
  BibleUnavailableError,
  chapterRef,
  getChapter,
  refToChapter,
} from '@/services/bible';
import { markChapterRead, unmarkChapterRead } from '@/services/readings';
import { localDateKey, processCompletion } from '@/services/streak';
import type { DbReadingLog } from '@/db/local';

export default function ReadPage() {
  const params = useParams();
  const ref = decodeURIComponent(String(params?.ref || ''));
  const { user, db, updateUser } = useAuth();
  const parsed = ref ? refToChapter(ref) : null;

  const [verses, setVerses] = useState<string[] | null>(null);
  const [log, setLog] = useState<DbReadingLog | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const today = useMemo(
    () => (user ? localDateKey(new Date(), user.timezone || 'UTC') : ''),
    [user],
  );

  const sameRef = useCallback(
    (a: string, b: string) => {
      const pa = refToChapter(a);
      const pb = refToChapter(b);
      return Boolean(pa && pb && pa.book === pb.book && pa.chapter === pb.chapter);
    },
    [],
  );

  useEffect(() => {
    if (!user || !db || !parsed) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setVerses(null);

    (async () => {
      try {
        const data = await getChapter(
          parsed.book,
          parsed.chapter,
          user.translation === 'web' ? 'web' : 'kjv',
        );
        if (!cancelled) setVerses(data);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof BibleUnavailableError
              ? 'This chapter could not be loaded. Check your connection, then retry — read it once and it will be cached for offline use.'
              : 'The Bible chapter could not be loaded. Please try again.',
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [parsed?.book, parsed?.chapter, user?.translation, db, user?.id, attempt]);

  useEffect(() => {
    if (!user || !db || !today || !parsed) return;
    let cancelled = false;
    (async () => {
      const logs = (await db.reading_logs.where('user_id').equals(user.id).toArray()) as DbReadingLog[];
      if (cancelled) return;
      setLog(logs.find((l) => l.target_date === today && sameRef(l.book_chapter_ref, ref)) ?? null);
    })();
    return () => {
      cancelled = true;
    };
  }, [db, user?.id, today, parsed?.book, parsed?.chapter, ref, sameRef]);

  const handleMark = useCallback(async () => {
    if (!user || !db || !parsed || log?.status === 'completed') return;
    setBusy(true);
    setNotice(null);
    try {
      const result = await markChapterRead(db, user, ref, today);
      await updateUser(result.user);
      setLog(result.log);
      setNotice(
        result.dayComplete
          ? 'Chapter complete — your daily goal is done.'
          : 'Chapter marked complete.',
      );
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Could not mark this chapter complete.');
    } finally {
      setBusy(false);
    }
  }, [user, db, parsed, log?.status, ref, today, updateUser]);

  const handleUndo = useCallback(async () => {
    if (!user || !db || !parsed || log?.status !== 'completed') return;
    setBusy(true);
    setNotice(null);
    try {
      await unmarkChapterRead(db, user, ref, today);
      const fresh = (await db.reading_logs.where('user_id').equals(user.id).toArray()) as DbReadingLog[];
      const evaluation = processCompletion({ user, logs: fresh, today });
      await updateUser(evaluation.user);
      setLog(fresh.find((l) => l.target_date === today && sameRef(l.book_chapter_ref, ref)) ?? null);
      setNotice('Chapter marked unread. Your streak was recalculated.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Could not unmark this chapter.');
    } finally {
      setBusy(false);
    }
  }, [user, db, parsed, log?.status, ref, today, updateUser, sameRef]);

  if (!parsed) {
    return (
      <div className="reader">
        <header className="reader__header">
          <Link href="/today" className="btn btn--ghost btn--sm" aria-label="Back to Today">
            <ArrowLeft size={18} />
          </Link>
          <div className="reader__title">
            <h1>Chapter not found</h1>
            <p>{parsed ? ref : 'Use a reference like “John 3:16” or “Genesis 1”.'}</p>
          </div>
        </header>
        <div className="empty" style={{ marginTop: 24 }}>
          <div className="empty__icon"><BookOpen aria-hidden="true" /></div>
          <h3>We could not read that reference</h3>
          <p className="small">
            Choose a book and chapter from Today, or check the spelling of the reference.
          </p>
          <Link href="/today" className="btn btn--primary" style={{ marginTop: 14 }}>
            Open Today’s Reading
          </Link>
        </div>
      </div>
    );
  }

  const translation = BIBLE_TRANSLATIONS.find((t) => t.value === (user?.translation === 'web' ? 'web' : 'kjv'));
  const title = chapterRef(parsed.book, parsed.chapter);

  return (
    <div className="reader">
      <header className="reader__header">
        <Link href="/today" className="btn btn--ghost btn--sm" aria-label="Back to Today">
          <ArrowLeft size={18} />
        </Link>
        <div className="reader__title">
          <h1>{title}</h1>
          <p>
            {verses ? `${verses.length} verses` : 'Loading chapter'} ·{' '}
            {translation?.label || 'King James Version (KJV)'}
          </p>
        </div>
        {log?.status === 'completed' ? (
          <span className="badge badge--gold">
            <Check size={14} aria-hidden="true" /> Done
          </span>
        ) : null}
      </header>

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

      {error ? (
        <div className="empty">
          <div className="empty__icon"><BookOpen aria-hidden="true" /></div>
          <h3>Chapter unavailable</h3>
          <p className="small">{error}</p>
          <button
            className="btn btn--primary"
            style={{ marginTop: 14 }}
            onClick={() => setAttempt((n) => n + 1)}
            disabled={loading}
          >
            {loading ? <Loader2 size={16} className="spin" /> : <RotateCcw size={16} />} Try again
          </button>
        </div>
      ) : loading ? (
        <div className="empty">
          <div className="empty__icon"><BookOpen aria-hidden="true" /></div>
          <h3>Opening {title}…</h3>
          <p className="small">Loading the chapter and checking today’s progress.</p>
        </div>
      ) : (
        <div
          className="reader__prose"
          style={{ fontSize: `${Math.min(24, 17 * (user?.font_scale || 1))}px` }}
        >
          {verses?.map((text, i) => (
            <p className="verse" key={`${i}-${text.slice(0, 24)}`}>
              <span className="verse__num">{i + 1}</span>
              {text}
            </p>
          ))}
        </div>
      )}

      <div className="reader__bar">
        <Link href="/today" className="btn btn--secondary btn--sm">
          <ArrowLeft size={16} aria-hidden="true" /> Today
        </Link>
        <button
          className={`btn ${log?.status === 'completed' ? 'btn--secondary' : 'btn--primary'}`}
          onClick={log?.status === 'completed' ? handleUndo : handleMark}
          disabled={busy || loading}
        >
          {busy ? (
            <Loader2 size={16} className="spin" aria-hidden="true" />
          ) : log?.status === 'completed' ? (
            <RotateCcw size={16} aria-hidden="true" />
          ) : (
            <Check size={16} aria-hidden="true" />
          )}
          {busy
            ? 'Working…'
            : log?.status === 'completed'
              ? 'Mark unread'
              : 'Mark complete'}
        </button>
        <Link href={`/learns?ref=${encodeURIComponent(ref)}`} className="btn btn--secondary btn--sm">
          <PenLine size={16} aria-hidden="true" /> Learn
        </Link>
      </div>
    </div>
  );
}
