'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function TrackerPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/today');
  }, [router]);

  return (
    <main className="auth-shell">
      <div className="auth-card auth-card--center">
        <p className="small muted">Opening Today…</p>
      </div>
    </main>
  );
}