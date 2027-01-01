'use client';

interface StreakProgressCardProps {
  currentStreak: number;
  completed: number;
  target: number;
}

export default function StreakProgressCard({
  currentStreak,
  completed,
  target,
}: StreakProgressCardProps) {
  const pct = target > 0 ? Math.min(100, Math.round((completed / target) * 100)) : 0;
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '16px',
        borderRadius: 14,
        background: 'linear-gradient(135deg, var(--card, #fff), var(--surface, #f5efe6))',
        border: `1px solid var(--border, #ddd)`,
        marginBottom: 16,
      }}
    >
      <div>
        <div style={{ fontSize: 11, color: 'var(--muted-foreground, #666)', textTransform: 'uppercase', letterSpacing: '0.5px', fontWeight: 600 }}>
          Streak
        </div>
        <div style={{ fontFamily: 'var(--font-serif, Literata)', fontSize: 32, fontWeight: 700, color: 'var(--ink, #2b241c)', lineHeight: 1 }}>
          {currentStreak}
        </div>
        <div style={{ fontSize: 12, color: 'var(--muted-foreground, #666)', marginTop: 2 }}>
          {completed} / {target} today
        </div>
      </div>
      <div
        style={{
          width: 96,
          height: 8,
          background: 'var(--muted, #f3e8dc)',
          borderRadius: 4,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            width: `${pct}%`,
            height: '100%',
            background: 'var(--accent, #8b4513)',
            borderRadius: 4,
            transition: 'width 0.3s ease',
          }}
        />
      </div>
      <div style={{ textAlign: 'right', fontSize: 12, color: 'var(--muted-foreground, #666)' }}>
        {pct}%
      </div>
    </div>
  );
}
