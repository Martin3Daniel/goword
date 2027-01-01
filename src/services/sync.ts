import type { SupabaseClient } from '@supabase/supabase-js';
import { getMeta, setMeta, type DbNote, type DbReadingLog, type DbSyncQueue, type DbUser, type GoWordDb } from '@/db/local';
import { planPositionFromRef, refFor } from './books';

export type SyncEntityType = 'User' | 'ReadingLog' | 'Note';
export type SyncState = 'offline' | 'synced' | 'queued' | 'syncing' | 'error';

export interface RemotePushEntry {
  entity_type: SyncEntityType;
  entity_id: string;
  record: unknown;
}

export interface RemotePullRecord {
  entity_type: SyncEntityType;
  entity_id: string;
  record: unknown;
  server_updated_at: string;
}

export interface RemoteAdapter {
  push(entry: RemotePushEntry): Promise<void>;
  pullSince(since: string): Promise<RemotePullRecord[]>;
}

interface SyncManagerOptions {
  db: GoWordDb;
  remote: RemoteAdapter;
  onStateChange?: (state: SyncState) => void;
  onPendingCount?: (count: number) => void;
  backoffBaseMs?: number;
  backoffMaxMs?: number;
  sleep?: (ms: number) => Promise<void>;
  online?: () => boolean;
}

type SyncDb = Pick<
  GoWordDb,
  'users' | 'reading_logs' | 'notes' | 'sync_queue' | 'meta'
>;

const ENTITY_PRIORITY: Record<SyncEntityType, number> = {
  User: 0,
  ReadingLog: 1,
  Note: 2,
};

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function defaultOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

function sortQueue(entries: DbSyncQueue[]): DbSyncQueue[] {
  return [...entries].sort((a, b) => {
    const priority = ENTITY_PRIORITY[a.entity_type] - ENTITY_PRIORITY[b.entity_type];
    if (priority !== 0) return priority;
    const time = a.client_timestamp.localeCompare(b.client_timestamp);
    if (time !== 0) return time;
    return a.id.localeCompare(b.id);
  });
}

function userToRow(user: DbUser): Record<string, unknown> {
  return {
    user_id: user.id,
    email: user.email ?? '',
    daily_goal_count: user.daily_goal_count,
    timezone: user.timezone,
    start_ref: user.start_ref,
    position_ref: refFor(user.plan_position.book, user.plan_position.chapter),
    plan_version: user.planVersion ?? 1,
    current_streak: user.current_streak ?? 0,
    longest_streak: user.longest_streak ?? 0,
    onboarded_at: user.onboarded_at ?? null,
    translation: user.translation,
    font_scale: user.font_scale,
    theme: user.theme,
    last_completed_date: user.last_completed_date ?? null,
    updated_at: new Date().toISOString(),
  };
}

function readingLogToRow(log: DbReadingLog): Record<string, unknown> {
  return {
    log_id: log.id,
    user_id: log.user_id,
    target_date: log.target_date,
    book_chapter_ref: log.book_chapter_ref,
    is_catchup: log.is_catchup,
    required_multiplier: log.required_multiplier,
    status: log.status,
    completed_at: log.completed_at,
    updated_at: log.updated_at,
    server_updated_at: log.updated_at,
    plan_generation: log.plan_generation ?? 0,
  };
}

function noteToRow(note: DbNote): Record<string, unknown> {
  return {
    note_id: note.id,
    user_id: note.user_id,
    log_id: note.log_id ?? null,
    input_mode: note.input_mode,
    raw_transcript: note.raw_transcript ?? null,
    filtered_text: note.filtered_text,
    book_chapter_ref: note.book_chapter_ref ?? null,
    book: note.book ?? null,
    chapter: note.chapter ?? null,
    batch_id: note.batch_id ?? null,
    task_date: note.task_date ?? null,
    batch_range: note.batch_range ?? null,
    is_compiled: note.is_compiled,
    created_at: note.created_at,
    updated_at: note.updated_at,
    server_updated_at: note.updated_at,
  };
}

function rowToUser(row: Record<string, any>): DbUser {
  const start =
    planPositionFromRef(String(row.start_ref ?? 'Genesis 1')) ?? { book: 0, chapter: 1 };
  const current =
    planPositionFromRef(String(row.position_ref ?? row.start_ref ?? 'Genesis 1')) ?? start;
  return {
    id: String(row.user_id),
    oauth_provider_id: 'supabase',
    email: row.email ?? null,
    timezone: row.timezone,
    daily_goal_count: Number(row.daily_goal_count),
    start_ref: String(row.start_ref ?? 'Genesis 1'),
    startBook: start.book,
    startChapter: start.chapter,
    planVersion: Math.max(1, Number(row.plan_version ?? 1)),
    current_streak: Number(row.current_streak ?? 0),
    longest_streak: Number(row.longest_streak ?? 0),
    plan_position: current,
    translation: row.translation === 'web' ? 'web' : 'kjv',
    font_scale: Number(row.font_scale ?? 1),
    theme: row.theme ?? 'system',
    onboarded: Boolean(row.onboarded_at),
    onboarded_at: row.onboarded_at ?? null,
    last_completed_date: row.last_completed_date ?? null,
    updated_at: String(row.updated_at),
    sync_state: 'synced',
  };
}

function rowToReadingLog(row: Record<string, any>): DbReadingLog {
  return {
    id: String(row.log_id),
    user_id: String(row.user_id),
    target_date: String(row.target_date),
    book_chapter_ref: String(row.book_chapter_ref),
    is_catchup: Boolean(row.is_catchup),
    required_multiplier: Number(row.required_multiplier ?? 1),
    status: row.status === 'completed' ? 'completed' : 'pending',
    completed_at: row.completed_at ?? null,
    updated_at: String(row.updated_at),
    sync_state: 'synced',
    plan_generation: Number(row.plan_generation ?? 0),
  };
}

function rowToNote(row: Record<string, any>): DbNote {
  return {
    id: String(row.note_id),
    user_id: String(row.user_id),
    log_id: row.log_id ?? null,
    input_mode: row.input_mode === 'voice' ? 'voice' : 'typed',
    raw_transcript: row.raw_transcript ?? null,
    filtered_text: String(row.filtered_text ?? ''),
    book_chapter_ref: row.book_chapter_ref ?? null,
    book: row.book ?? null,
    chapter: row.chapter ?? null,
    batch_id: row.batch_id ?? null,
    task_date: row.task_date ?? null,
    batch_range: row.batch_range ?? null,
    is_compiled: Boolean(row.is_compiled),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
    sync_state: 'synced',
  };
}

function recordFromRow(
  entityType: SyncEntityType,
  row: Record<string, any>,
): DbUser | DbReadingLog | DbNote | null {
  if (entityType === 'User') return rowToUser(row);
  if (entityType === 'ReadingLog') return rowToReadingLog(row);
  if (entityType === 'Note') return rowToNote(row);
  return null;
}

async function findLocal(
  db: SyncDb,
  entityType: SyncEntityType,
  id: string,
): Promise<DbUser | DbReadingLog | DbNote | undefined> {
  if (entityType === 'User') return db.users.get(id);
  if (entityType === 'ReadingLog') return db.reading_logs.get(id);
  return db.notes.get(id);
}

async function importRemote(
  db: SyncDb,
  entry: RemotePullRecord,
): Promise<void> {
  const record = recordFromRow(entry.entity_type, entry.record as Record<string, any>);
  if (!record) return;
  const local = await findLocal(db, entry.entity_type, entry.entity_id);
  if (local && local.sync_state === 'queued') return;
  if (local && String(local.updated_at) > String(entry.server_updated_at)) return;

  if (entry.entity_type === 'User') {
    await db.users.put({ ...(record as DbUser), sync_state: 'synced' });
  } else if (entry.entity_type === 'ReadingLog') {
    await db.reading_logs.put({ ...(record as DbReadingLog), sync_state: 'synced' });
  } else {
    await db.notes.put({ ...(record as DbNote), sync_state: 'synced' });
  }
}

export function createSupabaseRemote(supabase: SupabaseClient): RemoteAdapter {
  const overlapMs = 5_000;

  function profileRow(user: DbUser) {
    return userToRow(user);
  }

  return {
    async push(entry) {
      if (entry.entity_type === 'User') {
        const user = entry.record as DbUser;
        const { error } = await supabase
          .from('profiles')
          .upsert(profileRow(user), { onConflict: 'user_id' });
        if (error) throw error;
        return;
      }

      if (entry.entity_type === 'ReadingLog') {
        const log = entry.record as DbReadingLog;
        const { error } = await supabase
          .from('reading_logs')
          .upsert(readingLogToRow(log), { onConflict: 'log_id' });
        if (error) throw error;
        return;
      }

      const note = entry.record as DbNote;
      if (note.is_compiled) return;
      const { error } = await supabase
        .from('notes')
        .upsert(noteToRow(note), { onConflict: 'note_id' });
      if (error) throw error;
    },

    async pullSince(since) {
      const from = new Date(Date.parse(since) - overlapMs).toISOString();
      const records: RemotePullRecord[] = [];
      let last = from;

      for (const entityType of ['User', 'ReadingLog', 'Note'] as const) {
        const table =
          entityType === 'User' ? 'profiles' : entityType === 'ReadingLog' ? 'reading_logs' : 'notes';
        let after = from;

        for (let page = 0; page < 20; page += 1) {
          let query = supabase
            .from(table)
            .select('*')
            .gte('server_updated_at', after)
            .order('server_updated_at', { ascending: true })
            .limit(500);

          if (page > 0) {
            query = query.gt('server_updated_at', after);
          }

          const { data, error } = await query;
          if (error) throw error;
          const rows = (data ?? []) as Record<string, any>[];
          if (rows.length === 0) break;

          for (const row of rows) {
            records.push({
              entity_type: entityType,
              entity_id: String(row[entityType === 'User' ? 'user_id' : entityType === 'ReadingLog' ? 'log_id' : 'note_id']),
              record: row,
              server_updated_at: String(row.server_updated_at),
            });
          }

          const newest = rows[rows.length - 1].server_updated_at;
          if (newest <= after) break;
          after = String(newest);
          if (rows.length < 500) break;
        }
      }

      return records;
    },
  };
}

export function createSyncManager(options: SyncManagerOptions) {
  const {
    db,
    remote,
    onStateChange,
    onPendingCount,
    backoffBaseMs = 500,
    backoffMaxMs = 30_000,
    sleep = defaultSleep,
    online = defaultOnline,
  } = options;

  let state: SyncState = 'offline';
  let flushing = false;
  let abort = false;
  let lastError: string | null = null;

  const setState = (next: SyncState) => {
    state = next;
    lastError = next === 'error' ? lastError : null;
    onStateChange?.(next);
  };

  const refreshState = async () => {
    const count = await db.sync_queue.count();
    onPendingCount?.(count);
    if (!online()) {
      setState('offline');
    } else if (flushing) {
      setState('syncing');
    } else if (count > 0) {
      setState('queued');
    } else {
      setState('synced');
    }
  };

  const markSynced = async (entry: DbSyncQueue) => {
    await db.transaction('rw', db.sync_queue, db.users, db.reading_logs, db.notes, async () => {
      const local = await findLocal(db, entry.entity_type, entry.entity_id);
      if (local && local.sync_state === 'queued') {
        if (entry.entity_type === 'User') {
          await db.users.put({ ...(local as DbUser), sync_state: 'synced' });
        } else if (entry.entity_type === 'ReadingLog') {
          await db.reading_logs.put({ ...(local as DbReadingLog), sync_state: 'synced' });
        } else {
          await db.notes.put({ ...(local as DbNote), sync_state: 'synced' });
        }
      }
      await db.sync_queue.delete(entry.id);
    });
  };

  const pullDelta = async () => {
    const since = (await getMeta(db, 'last_sync_at')) ?? '1970-01-01T00:00:00.000Z';
    const records = await remote.pullSince(since);
    if (records.length === 0) return;

    let maxUpdated = since;
    for (const entry of records) {
      await importRemote(db, entry);
      if (entry.server_updated_at > maxUpdated) maxUpdated = entry.server_updated_at;
    }
    await setMeta(db, 'last_sync_at', maxUpdated);
  };

  const flushQueue = async () => {
    if (flushing) return;
    flushing = true;
    abort = false;
    setState('syncing');

    try {
      // eslint-disable-next-line no-constant-condition
      while (true) {
        const entries = sortQueue(await db.sync_queue.toArray());
        if (entries.length === 0) break;
        const entry = entries[0];

        try {
          const payload = JSON.parse(entry.payload_json) as unknown;
          await remote.push({
            entity_type: entry.entity_type,
            entity_id: entry.entity_id,
            record: payload,
          });
          await markSynced(entry);
        } catch (error) {
          const retryCount = (entry.retry_count ?? 0) + 1;
          lastError = error instanceof Error ? error.message : String(error);
          await db.sync_queue.update(entry.id, {
            retry_count: retryCount,
            updated_at: new Date().toISOString(),
          });
          if (abort || !online()) {
            setState(online() ? 'queued' : 'offline');
            break;
          }
          const delay = Math.min(backoffBaseMs * 2 ** (retryCount - 1), backoffMaxMs);
          await sleep(delay);
          if (abort) break;
        }
      }

      await pullDelta();
      lastError = null;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
      setState('error');
    } finally {
      flushing = false;
      if (state !== 'error') await refreshState();
    }
  };

  const syncNow = async () => {
    if (flushing) return;
    if (!online()) {
      setState('offline');
      return;
    }
    await flushQueue();
  };

  const start = () => {
    if (typeof window === 'undefined') return;
    window.addEventListener('online', () => void syncNow());
    window.addEventListener('offline', () => setState('offline'));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && online()) void syncNow();
    });
    void refreshState();
  };

  return {
    start,
    syncNow,
    getState: () => state,
    getError: () => lastError,
    getPendingCount: () => db.sync_queue.count(),
    stopFlush: () => {
      abort = true;
    },
  };
}