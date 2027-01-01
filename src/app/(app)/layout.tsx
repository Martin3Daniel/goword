'use client';

import { useAuth } from '@/lib/auth-context';
import { ThemeSync } from '@/components/theme-sync';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  return (
    <>
      <ThemeSync theme={user?.theme} />
      <main>{children}</main>
    </>
  );
}