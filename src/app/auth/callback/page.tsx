'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

export default function AuthCallbackPage() {
  const router = useRouter();
  const [state, setState] = useState<'working' | 'error'>('working');

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    const rawNext = params.get('next') ?? '/today';
    const safeNext = rawNext.startsWith('/') ? rawNext : '/today';

    async function complete() {
      if (!code) {
        if (!cancelled) {
          setState('error');
          router.replace('/login?error=auth');
        }
        return;
      }

      const supabase = createClient();
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (cancelled) return;

      if (error) {
        setState('error');
        router.replace('/login?error=auth');
        return;
      }

      router.replace(safeNext);
      router.refresh();
    }

    void complete();
    return () => {
      cancelled = true;
    };
  }, [router]);

  return (
    <main className="auth-shell">
      <div className="auth-card auth-card--center">
        {state === 'working' ? (
          <>
            <Loader2 className="spin" aria-hidden="true" size={28} />
            <p className="small muted">Completing sign-in…</p>
          </>
        ) : (
          <>
            <p className="small">Sign-in could not be completed.</p>
            <button
              type="button"
              className="btn btn--primary"
              style={{ marginTop: 14 }}
              onClick={() => router.replace('/login?error=auth')}
            >
              Return to sign in
            </button>
          </>
        )}
      </div>
    </main>
  );
}