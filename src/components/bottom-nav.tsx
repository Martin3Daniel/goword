'use client';

import Link from 'next/link';

const tabs: { href: string; label: string }[] = [
  { href: '/today', label: 'Today' },
  { href: '/tracker', label: 'Tracker' },
  { href: '/lens', label: 'Learns' },
  { href: '/history', label: 'History' },
  { href: '/settings', label: 'Settings' },
];

export default function BottomNav({ active }: { active: string }) {
  return (
    <nav
      style={{
        position: 'fixed',
        bottom: 0,
        left: 0,
        right: 0,
        display: 'flex',
        justifyContent: 'space-around',
        borderTop: '1px solid var(--border, #ddd)',
        background: 'var(--card, #fff)',
        padding: '8px 0',
        zIndex: 50,
      }}
    >
      {tabs.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          style={{
            padding: '8px',
            minHeight: 44,
            display: 'flex',
            alignItems: 'center',
            flexDirection: 'column',
            gap: 4,
            color: active === t.label ? 'var(--accent, #8b4513)' : 'var(--muted-foreground, #666)',
            textDecoration: 'none',
            fontSize: 11,
            fontWeight: 600,
          }}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
