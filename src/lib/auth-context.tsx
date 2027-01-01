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
import { planPositionFromRef, refFor } from '@/services/books';
import {
  normalizeUserPlan,
  readPlanCache,
  reconcilePlan,
  writePlanCache,
  type PlanPatch,
} from '@/services/plan';
import { localDateKey } from '@/services/streak';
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
  position_ref?: string | null;
  plan_version?: number | null;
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
  updatePlan: (patch: PlanPatch) => Promise<DbUser>;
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
  const start =
    planPositionFromRef(row.start_ref) ?? { book: 0, chapter: 1 };
  const current =
    planPositionFromRef(row.position_ref ?? row.start_ref) ?? start;

  return {
    id: row.user_id,
    oauth_provider_id: 'supabase',
    email: row.email,
    timezone: row.timezone,
    daily_goal_count: row.daily_goal_count,
    start_ref: row.start_ref,
    startBook: start.book,
    startChapter: start.chapter,
    planVersion: Math.max(1, Number(row.plan_version ?? 1)),
    current_streak: row.current_streak,
    longest_streak: row.longest_streak,
    plan_position: current,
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
      if (profile) profile = normalizeUserPlan(profile, readPlanCache(userId));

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
        profile = normalizeUserPlan(profile, readPlanCache(userId));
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

  const commitUser = useCallback(
    async (next: DbUser) => {
      const dbx = dbRef.current;
      if (!dbx) throw new Error('Your local database is not ready.');
      const saved = await recordUser(dbx, next);
      userRef.current = saved;
      setUser(saved);
      setNeedsSetup(!saved.onboarded_at);
      localStorage.setItem('goword.last-user', saved.id);
      writePlanCache(saved);
      void syncManagerRef.current?.syncNow();
      return saved;
    },
    [],
  );

  const updateUser = useCallback(
    async (partial: Partial<DbUser>) => {
      const current = userRef.current;
      const dbx = dbRef.current;
      if (!current || !dbx) return;

      let next: DbUser = {
        ...current,
        ...partial,
        updated_at: new Date().toISOString(),
      };

      if (partial.start_ref) {
        const plan = planPositionFromRef(partial.start_ref);
        if (plan) {
          next.start_ref = partial.start_ref;
          next.startBook = plan.book;
          next.startChapter = plan.chapter;
        }
      }

      if (partial.startBook !== undefined || partial.startChapter !== undefined) {
        const book = partial.startBook ?? current.startBook ?? current.plan_position.book;
        const chapter =
          partial.startChapter ?? current.startChapter ?? current.plan_position.chapter;
        next.startBook = book;
        next.startChapter = chapter;
        next.start_ref = refFor(book, chapter);
        if (!partial.plan_position) next.plan_position = { book, chapter };
      }

      if (partial.plan_position) next.plan_position = partial.plan_position;
      if (partial.onboarded_at) next.onboarded = true;

      await commitUser(next);
    },
    [commitUser],
  );

  const updatePlan = useCallback(
    async (patch: PlanPatch) => {
      const current = userRef.current;
      const dbx = dbRef.current;
      if (!current || !dbx) throw new Error('Your local database is not ready.');

      const startChanged =
        patch.startBook !== undefined || patch.startChapter !== undefined;
      const planChanged = startChanged || patch.dailyGoal !== undefined;
      const startBook =
        patch.startBook ?? current.startBook ?? current.plan_position.book;
      const startChapter =
        patch.startChapter ?? current.startChapter ?? current.plan_position.chapter;
      const nextVersion = planChanged
        ? (current.planVersion ?? 1) + 1
        : (current.planVersion ?? 1);

      const next: DbUser = {
        ...current,
        startBook,
        startChapter,
        start_ref: refFor(startBook, startChapter),
        daily_goal_count: patch.dailyGoal ?? current.daily_goal_count,
        translation: patch.translation ?? current.translation,
        font_scale: patch.fontScale ?? current.font_scale,
        theme: patch.theme ?? current.theme,
        planVersion: nextVersion,
        plan_position: startChanged
          ? { book: startBook, chapter: startChapter }
          : current.plan_position,
        onboarded_at: patch.markComplete
          ? new Date().toISOString()
          : current.onboarded_at,
        onboarded: patch.markComplete ? true : current.onboarded,
      };

      const saved = planChanged
        ? await reconcilePlan(dbx, next, {
            today: localDateKey(new Date(), current.timezone),
            startOverride: startChanged,
          })
        : next;

      return commitUser(saved);
    },
    [commitUser],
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
      updatePlan,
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
      updatePlan,
      syncNow,
      signOut,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}