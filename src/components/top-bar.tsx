'use client';

export default function TopBar({ title }: { title: string }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '12px 16px',
        borderBottom: '1px solid var(--border, #ddd)',
        background: 'var(--card, #fff)',
        position: 'sticky',
        top: 0,
        zIndex: 40,
      }}
    >
      <span style={{ fontWeight: 700, fontSize: 18, letterSpacing: '-0.5px', color: 'var(--accent, #8b4513)' }}>
        GoWord
      </span>
      <span style={{ fontSize: 14, color: 'var(--muted-foreground, #666)', fontWeight: 600 }}>
        {title}
      </span>
    </div>
  );
}
