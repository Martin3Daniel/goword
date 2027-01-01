'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/client';
import {
  closeLocalDb,
  getLocalDb,
  type DbUser,
  type GoWordDb,
} from '@/db/local';
import { recordUser } from '@/db/repositories';
import { planPositionFromRef } from '@/services/books';
import { refFor } from '@/services/books';
import {
  createSupabaseRemote,
  createSyncManager,
  type SyncState,
} from '@/services/sync';

interface ProfileRow {
  user_id: string;
  email: string | null;
  daily_goal_count: number;
  timezone: string;
  start_ref: string;
  current_streak: number;
  longest_streak: number;
  created_at: string;
  updated_at: string;
  server_updated_at: string;
  onboarded_at: string | null;
  translation: 'kjv' | 'web';
  font_scale: number;
  theme: string;
  last_completed_date: string | null;
}

interface AuthContextValue {
  user: DbUser | null;
  db: GoWordDb | null;
  loading: boolean;
  needsSetup: boolean;
  syncState: SyncState;
  pendingCount: number;
  syncError: string | null;
  updateUser: (partial: Partial<DbUser>) => Promise<void>;
  syncNow: () => Promise<void>;
  signOut: (options?: {
    force?: boolean;
    clearQueue?: boolean;
    clearLocalData?: boolean;
  }) => Promise<{ ok: boolean; message?: string; pending?: number }>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

function profileToUser(row: ProfileRow): DbUser {
  const plan =
    planPositionFromRef(row.start_ref) ?? { book: 0, chapter: 1 };
  return {
    id: row.user_id,
    oauth_provider_id: 'supabase',
    email: row.email,
    timezone: row.timezone,
    daily_goal_count: row.daily_goal_count,
    start_ref: row.start_ref,
    current_streak: row.current_streak,
    longest_streak: row.longest_streak,
    plan_position: plan,
    translation: row.translation === 'web' ? 'web' : 'kjv',
    font_scale: Number(row.font_scale ?? 1),
    theme: row.theme ?? 'system',
    onboarded: Boolean(row.onboarded_at),
    onboarded_at: row.onboarded_at ?? null,
    last_completed_date: row.last_completed_date,
    updated_at: row.updated_at,
    sync_state: 'synced',
  };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const supabaseRef = useRef<SupabaseClient | null>(null);
  if (!supabaseRef.current) supabaseRef.current = createClient();
  const supabase = supabaseRef.current;

  const [user, setUser] = useState<DbUser | null>(null);
  const [db, setDb] = useState<GoWordDb | null>(null);
  const [loading, setLoading] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [syncState, setSyncState] = useState<SyncState>('offline');
  const [pendingCount, setPendingCount] = useState(0);
  const [syncError, setSyncError] = useState<string | null>(null);

  const userRef = useRef<DbUser | null>(null);
  const dbRef = useRef<GoWordDb | null>(null);
  const syncManagerRef = useRef<ReturnType<typeof createSyncManager> | null>(null);
  const activeRef = useRef(true);

  const clearSession = useCallback(() => {
    closeLocalDb();
    userRef.current = null;
    dbRef.current = null;
    syncManagerRef.current = null;
    setUser(null);
    setDb(null);
    setNeedsSetup(false);
    setSyncState('offline');
    setPendingCount(0);
    setSyncError(null);
  }, []);

  const loadSession = useCallback(
    async () => {
      const sb = supabaseRef.current;
      if (!sb) return;
      const active = activeRef.current;
      if (!active) return;

      const { data } = await sb.auth.getSession();
      const session = data.session;

      if (!session) {
        if (active) {
          clearSession();
          setLoading(false);
        }
        return;
      }

      const userId = session.user.id;
      localStorage.setItem('goword.last-user', userId);
      const dbx = getLocalDb(userId);
      const local = await dbx.users.get(userId);

      const { data: row, error } = await sb
        .from('profiles')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();

      let profile: DbUser | null = null;
      if (row) profile = profileToUser(row as ProfileRow);
      if (local && (!row || error || local.sync_state === 'queued')) {
        profile = local;
      }

      if (!profile) {
        const timezone =
          Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
        const { data: inserted, error: insertError } = await sb
          .from('profiles')
          .insert({
            user_id: userId,
            email: session.user.email ?? '',
            timezone,
            daily_goal_count: 1,
            start_ref: 'Genesis 1',
          })
          .select('*')
          .single();

        if (insertError || !inserted) {
          if (active) {
            setSyncError(
              insertError?.message ?? 'Could not load your profile. Sign in again.',
            );
            setLoading(false);
          }
          return;
        }
        profile = profileToUser(inserted as unknown as ProfileRow);
      }

      if (!active) return;
      if (dbRef.current && dbRef.current !== dbx) {
        closeLocalDb();
        syncManagerRef.current = null;
      }

      userRef.current = profile;
      dbRef.current = dbx;
      setUser(profile);
      setDb(dbx);
      setNeedsSetup(!profile.onboarded_at);

      if (!syncManagerRef.current) {
        syncManagerRef.current = createSyncManager({
          db: dbx,
          remote: createSupabaseRemote(sb),
          onStateChange: (next) => setSyncState(next),
          onPendingCount: (count) => setPendingCount(count),
        });
        syncManagerRef.current.start();
      } else {
        void syncManagerRef.current.syncNow();
      }

      const pending = await dbx.sync_queue.count();
      setPendingCount(pending);
      setLoading(false);
    },
    [clearSession],
  );

  useEffect(() => {
    activeRef.current = true;
    const sb = supabaseRef.current;
    if (!sb) return;

    const {
      data: { subscription },
    } = sb.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        clearSession();
        setLoading(false);
        return;
      }
      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
        void loadSession();
      }
    });

    void loadSession();

    return () => {
      activeRef.current = false;
      subscription.unsubscribe();
    };
  }, [clearSession, loadSession]);

  const updateUser = useCallback(
    async (partial: Partial<DbUser>) => {
      const current = userRef.current;
      const dbx = dbRef.current;
      if (!current || !dbx) return;

      const next: DbUser = {
        ...current,
        ...partial,
        updated_at: new Date().toISOString(),
      };
      if (partial.plan_position) {
        next.start_ref = refFor(partial.plan_position.book, partial.plan_position.chapter);
      }
      if (partial.start_ref) {
        const plan = planPositionFromRef(partial.start_ref);
        if (plan) next.plan_position = plan;
      }
      if (partial.onboarded_at) next.onboarded = true;

      const saved = await recordUser(dbx, next);
      userRef.current = saved;
      setUser(saved);
      setNeedsSetup(!saved.onboarded_at);
      localStorage.setItem('goword.last-user', saved.id);
      void syncManagerRef.current?.syncNow();
    },
    [],
  );

  const syncNow = useCallback(async () => {
    setSyncError(null);
    await syncManagerRef.current?.syncNow();
  }, []);

  const signOut = useCallback(
    async (options: {
      force?: boolean;
      clearQueue?: boolean;
      clearLocalData?: boolean;
    } = {}) => {
      const dbx = dbRef.current;
      const pending = dbx ? await dbx.sync_queue.count() : 0;
      if (pending > 0 && !options.force && !options.clearQueue && !options.clearLocalData) {
        return { ok: false, pending };
      }

      const { error } = await supabase.auth.signOut();
      if (error) return { ok: false, message: error.message, pending };

      if (options.clearLocalData && dbx) {
        await Promise.all(dbx.tables.map((table) => table.clear()));
      } else if (options.clearQueue && dbx) {
        await dbx.sync_queue.clear();
      }

      if (activeRef.current) clearSession();
      return { ok: true, pending };
    },
    [clearSession, supabase],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      db,
      loading,
      needsSetup,
      syncState,
      pendingCount,
      syncError,
      updateUser,
      syncNow,
      signOut,
    }),
    [
      user,
      db,
      loading,
      needsSetup,
      syncState,
      pendingCount,
      syncError,
      updateUser,
      syncNow,
      signOut,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}