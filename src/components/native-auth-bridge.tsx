'use client';

import { useEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

export default function NativeAuthBridge() {
  const router = useRouter();

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    const listener = App.addListener('appUrlOpen', (event) => {
      try {
        const url = new URL(event.url);
        if (url.protocol !== 'com.goword.app:') return;
        if (url.hostname !== 'auth' || url.pathname !== '/callback') return;

        const code = url.searchParams.get('code');
        if (!code) return;

        const supabase = createClient();
        void supabase.auth.exchangeCodeForSession(code).then(({ error }) => {
          if (error) return;
          router.replace('/today');
          router.refresh();
        });
      } catch {
        // Ignore malformed deep-link URLs.
      }
    });

    return () => {
      void listener.then((handle) => handle.remove());
    };
  }, [router]);

  return null;
}
