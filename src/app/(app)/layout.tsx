'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { ThemeSync } from '@/components/theme-sync';

function Splash() {
  return (
    <main className="auth-shell">
      <div className="auth-card auth-card--center">
        <Loader2 className="spin" aria-hidden="true" size={28} />
        <p className="small muted">Opening GoWord…</p>
      </div>
    </main>
  );
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { user, loading, needsSetup } = useAuth();

  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace('/login');
      return;
    }
    if (needsSetup) {
      router.replace('/setup');
    }
  }, [loading, needsSetup, router, user]);

  if (loading || !user || needsSetup) return <Splash />;

  return (
    <>
      <ThemeSync theme={user.theme} />
      <main>{children}</main>
    </>
  );
}