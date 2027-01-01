'use client';

interface CatchUpBannerProps {
  isActive: boolean;
  multiplier: number;
  remainingCount: number;
}

export default function CatchUpBanner({
  isActive,
  multiplier,
  remainingCount,
}: CatchUpBannerProps) {
  if (!isActive) return null;
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '10px 14px',
        borderRadius: 10,
        background: 'var(--warning-bg, #fff4e6)',
        border: '1px solid var(--warning-border, #e0c48c)',
        color: 'var(--warning-text, #8a6414)',
        fontSize: 13,
        marginBottom: 12,
      }}
    >
      <span style={{ fontWeight: 700 }}>2× Catch-Up</span>
      <span>
        You missed yesterday. Today requires {multiplier}× the goal.
      </span>
      <span style={{ marginLeft: 'auto', fontWeight: 700 }}>
        {remainingCount} remaining
      </span>
    </div>
  );
}
