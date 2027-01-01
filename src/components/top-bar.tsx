'use client';

import Link from 'next/link';
import { ArrowLeft, Sparkles } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';

function SyncBadge() {
  const { syncState, pendingCount, syncError } = useAuth();
  const label =
    syncState === 'syncing'
      ? 'Syncing'
      : syncState === 'offline'
        ? 'Offline'
        : pendingCount > 0
          ? `${pendingCount} queued`
          : syncState === 'error'
            ? 'Sync error'
            : 'Synced';
  const tone =
    syncState === 'offline'
      ? 'badge--warn'
      : syncState === 'error'
        ? 'badge--red'
        : pendingCount > 0 || syncState === 'syncing'
          ? 'badge--gold'
          : 'badge--green';

  return (
    <span className={`badge ${tone}`} title={syncError ?? undefined}>
      <span className={`sync-dot sync-dot--${tone === 'badge--green' ? 'synced' : tone === 'badge--gold' ? 'pending' : 'pending'}`} aria-hidden="true" />
      {label}
    </span>
  );
}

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
      <SyncBadge />
      {action}
    </header>
  );
}