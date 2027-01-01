'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CloudOff,
  Feather,
  Flame,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';

const SLIDES = [
  {
    icon: BookOpen,
    kicker: 'Read first',
    title: 'GoWord keeps the word close.',
    body: 'A daily reading plan, chapter-linked reflections, and a streak that respects your time.',
    points: ['One chapter at a time', 'Learns tied to the text', 'A quiet place to think'],
  },
  {
    icon: CloudOff,
    kicker: 'Your device first',
    title: 'Saved locally before it syncs.',
    body: 'Reading and Learns live on this device first. The app keeps working while you are offline.',
    points: ['Offline reading and notes', 'Changes queue for sync', 'Nothing is lost on a weak signal'],
  },
  {
    icon: Feather,
    kicker: 'No ghost rewrites',
    title: 'Your words stay yours.',
    body: 'Reflections are saved verbatim. The optional filter only removes obvious filler, and Raw always keeps the original.',
    points: ['Typed text is untouched', 'Voice notes keep a raw transcript', 'Clean is reversible'],
  },
  {
    icon: Flame,
    kicker: 'A streak that thinks',
    title: 'The rhythm follows your day.',
    body: 'Timezones, missed days, and catch-up multipliers are handled by the reading engine.',
    points: ['Local timezone aware', 'Missed days adjust the plan', 'Progress is not silently reset'],
  },
];

export default function WelcomePage() {
  const router = useRouter();
  const { user, loading, needsSetup } = useAuth();
  const [index, setIndex] = useState(0);
  const slide = SLIDES[index];
  const last = index === SLIDES.length - 1;

  const go = useCallback(
    (next: number) => setIndex(Math.max(0, Math.min(SLIDES.length - 1, next))),
    [],
  );

  const next = useCallback(() => {
    if (last) finish();
    else setIndex((value) => Math.min(SLIDES.length - 1, value + 1));
  }, [last]);

  const prev = useCallback(() => go(index - 1), [go, index]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'ArrowRight') next();
      if (event.key === 'ArrowLeft') prev();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [next, prev]);

  useEffect(() => {
    if (loading) return;
    if (user) router.replace(needsSetup ? '/setup' : '/today');
  }, [loading, needsSetup, router, user]);

  function finish() {
    localStorage.setItem('goword.seenIntro', '1');
    if (user) {
      router.replace(needsSetup ? '/setup' : '/today');
      return;
    }
    router.replace('/login');
  }

  return (
    <main className="welcome-shell">
      <section className="welcome-card" aria-label="Welcome to GoWord">
        <div className="welcome-top">
          <span className="welcome-brand">
            <Sparkles aria-hidden="true" size={17} />
            GoWord
          </span>
          <span className="welcome-count">
            {index + 1} / {SLIDES.length}
          </span>
        </div>

        <div className="welcome-slide animate-slide" key={index}>
          <span className="welcome-icon">
            <slide.icon aria-hidden="true" size={28} strokeWidth={1.8} />
          </span>
          <p className="welcome-kicker">{slide.kicker}</p>
          <h1>{slide.title}</h1>
          <p>{slide.body}</p>
          <ul className="welcome-points">
            {slide.points.map((point) => (
              <li key={point}>
                <span aria-hidden="true">✓</span>
                {point}
              </li>
            ))}
          </ul>
        </div>

        <div className="welcome-progress" aria-hidden="true">
          <span style={{ width: `${((index + 1) / SLIDES.length) * 100}%` }} />
        </div>

        <div className="welcome-dots" role="tablist" aria-label="Welcome slides">
          {SLIDES.map((_, dotIndex) => (
            <button
              key={dotIndex}
              type="button"
              className="welcome-dot"
              aria-current={dotIndex === index ? 'step' : undefined}
              aria-label={`Go to slide ${dotIndex + 1}`}
              onClick={() => go(dotIndex)}
            />
          ))}
        </div>

        <div className="welcome-actions">
          {index > 0 ? (
            <button type="button" className="btn btn--secondary" onClick={prev}>
              <ArrowLeft aria-hidden="true" />
              Back
            </button>
          ) : (
            <span />
          )}
          <button type="button" className="btn btn--primary" onClick={next}>
            {last ? 'Start reading' : 'Next'}
            <ArrowRight aria-hidden="true" />
          </button>
        </div>

        <div className="welcome-foot">
          <span className="welcome-foot__note">Your device first. Sync when you are ready.</span>
          {last ? (
            <Link
              className="welcome-link"
              href={user ? (needsSetup ? '/setup' : '/today') : '/login'}
            >
              Get started
            </Link>
          ) : (
            <button type="button" className="welcome-link" onClick={finish}>
              Skip
            </button>
          )}
        </div>
      </section>
    </main>
  );
}