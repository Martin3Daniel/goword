'use client';

import { Flame, Check } from 'lucide-react';

export interface WeekDay {
  label: string;
  done: boolean;
  today: boolean;
}

interface StreakHeroProps {
  streak: number;
  completed: number;
  target: number;
  week: WeekDay[];
  multiplier?: number;
}

export default function StreakHero({
  streak,
  completed,
  target,
  week,
  multiplier = 1,
}: StreakHeroProps) {
  const pct = target > 0 ? Math.min(100, Math.round((completed / target) * 100)) : 0;
  const complete = target > 0 && completed >= target;

  return (
    <section className="streak-hero animate-slide" aria-label="Daily streak and progress">
      <div className="streak-hero__top">
        <div className="streak-badge" aria-hidden="true">
          <Flame />
        </div>
        <div className="streak-hero__titles">
          <h1>{streak > 0 ? `${streak} day streak` : 'Start your streak'}</h1>
          <p>
            {multiplier > 1
              ? `2× catch-up day · ${completed} of ${target} done`
              : completed === target
                ? 'Daily goal complete. Beautifully done.'
                : 'A few chapters a day keeps the habit alive.'}
          </p>
        </div>
        <div className="streak-hero__score">
          <strong>{streak}</strong>
          <span>{streak === 1 ? 'day' : 'days'}</span>
        </div>
      </div>

      <div className="week-strip" role="list" aria-label="Last seven days">
        {week.map((day) => (
          <div
            key={day.label}
            role="listitem"
            className={`day${day.done ? ' day--done' : ''}${day.today ? ' day--today' : ''}`}
          >
            <span className="day__dot" aria-hidden="true">
              {day.done ? <Check /> : null}
            </span>
            <span className="day__label">{day.label}</span>
          </div>
        ))}
      </div>

      <div className="progress">
        <div className="progress__top">
          <div className="progress__count">
            {completed} / {target} chapters
            <span> · {multiplier > 1 ? '2× target' : 'daily goal'}</span>
          </div>
          <div className="progress__pct">{pct}%</div>
        </div>
        <div
          className={`progress__track${complete ? '' : ''}`}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={target}
          aria-valuenow={completed}
          aria-label={`Daily reading progress: ${completed} of ${target} chapters`}
        >
          <div
            className={`progress__fill${complete ? ' progress__fill--complete' : ''}`}
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
    </section>
  );
}