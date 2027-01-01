'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function HomePage() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/welcome');
  }, [router]);

  return (
    <main className="auth-shell">
      <div className="auth-card auth-card--center">
        <p className="small muted">Opening GoWord…</p>
      </div>
    </main>
  );
}