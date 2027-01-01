'use client';

import Link from 'next/link';
import { ArrowLeft, Sparkles } from 'lucide-react';

interface TopBarProps {
  title: string;
  subtitle?: string;
  backHref?: string;
  action?: React.ReactNode;
}

export default function TopBar({ title, subtitle, backHref, action }: TopBarProps) {
  return (
    <header className="topbar">
      {backHref ? (
        <Link
          href={backHref}
          aria-label="Go back"
          className="btn btn--ghost btn--icon"
          style={{ minWidth: 44, padding: '8px 10px' }}
        >
          <ArrowLeft aria-hidden="true" />
        </Link>
      ) : (
        <Link href="/today" aria-label="Go to Today" className="topbar__brand">
          <Sparkles aria-hidden="true" size={18} style={{ color: 'var(--accent)' }} />
          <span style={{ fontWeight: 800, letterSpacing: '-0.02em' }}>GoWord</span>
        </Link>
      )}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="topbar__title" style={{ fontSize: 18 }}>
          {title}
        </div>
        {subtitle ? <div className="topbar__subtitle">{subtitle}</div> : null}
      </div>
      {action}
    </header>
  );
}