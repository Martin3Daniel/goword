'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { DbUser } from '@/db/local';
import { getLocalDb } from '@/db/local';

interface AuthContextType {
  user: DbUser | null;
  db: ReturnType<typeof getLocalDb> | null;
  loading: boolean;
  setUser: (user: DbUser) => void;
  updateUser: (partial: Partial<DbUser>) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUserState] = useState<DbUser | null>(null);
  const [dbInst, setDb] = useState<ReturnType<typeof getLocalDb> | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const id = 'local-user-1';
      const dbx = getLocalDb(id);
      let existing = await dbx.users.get(id);
      if (!existing) {
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
        await dbx.users.add({
          id,
          oauth_provider_id: 'local',
          email: null,
          timezone: tz,
          daily_goal_count: 1,
          start_ref: 'John 1',
          current_streak: 0,
          longest_streak: 0,
          plan_position: { book: 0, chapter: 1 },
          translation: 'kjv',
          font_scale: 1,
          theme: 'system',
          onboarded: false,
          updated_at: new Date().toISOString(),
        } as DbUser);
        existing = await dbx.users.get(id);
      }
      if (!cancelled && existing) {
        setUserState(existing);
        setDb(dbx);
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const setUser = useCallback((u: DbUser) => {
    setUserState(u);
  }, []);

  const updateUser = useCallback(async (partial: Partial<DbUser>) => {
    if (!user || !dbInst) return;
    const next = { ...user, ...partial, updated_at: new Date().toISOString() };
    await dbInst.users.put(next as DbUser);
    setUserState(next);
  }, [user, dbInst]);

  if (loading) return null;

  return (
    <AuthContext.Provider value={{ user, db: dbInst!, loading, setUser, updateUser }}>
      {children}
    </AuthContext.Provider>
  );
}
