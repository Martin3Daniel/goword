import Dexie, { type Table } from 'dexie';

export interface DbUser {
  id: string;
  oauth_provider_id?: string;
  email?: string | null;
  timezone: string;
  daily_goal_count: number;
  start_ref: string;
  startBook?: number;
  startChapter?: number;
  planVersion?: number;
  current_streak?: number | null;
  longest_streak?: number | null;
  plan_position: { book: number; chapter: number };
  translation: string;
  font_scale: number;
  theme: string;
  onboarded: boolean;
  onboarded_at?: string | null;
  last_completed_date?: string | null;
  updated_at: string;
  sync_state?: 'queued' | 'synced';
}

export interface DbReadingLog {
  id: string;
  user_id: string;
  target_date: string;
  book_chapter_ref: string;
  is_catchup: boolean;
  required_multiplier: number;
  status: 'pending' | 'completed';
  completed_at: string | null;
  updated_at: string;
  sync_state: 'queued' | 'synced';
  plan_generation?: number;
}

export interface DbNote {
  id: string;
  user_id: string;
  log_id?: string | null;
  input_mode: 'typed' | 'voice' | 'compiled';
  raw_transcript: string | null;
  filtered_text: string;
  book_chapter_ref: string | null;
  book?: string | null;
  chapter?: number | null;
  batch_id: string | null;
  task_date: string | null;
  batch_range: string | null;
  is_compiled: boolean;
  created_at: string;
  updated_at: string;
  sync_state: 'queued' | 'synced';
}

export interface DbSyncQueue {
  id: string;
  entity_type: 'User' | 'ReadingLog' | 'Note';
  entity_id: string;
  operation: 'INSERT' | 'UPDATE' | 'DELETE';
  payload_json: string;
  client_timestamp: string;
  retry_count: number;
  updated_at: string;
}

export interface DbMeta {
  key: string;
  value: string;
  updated_at: string;
}

export class GoWordDb extends Dexie {
  users!: Table<DbUser, string>;
  reading_logs!: Table<DbReadingLog, string>;
  notes!: Table<DbNote, string>;
  sync_queue!: Table<DbSyncQueue, string>;
  meta!: Table<DbMeta, string>;

  constructor(userId: string) {
    super(`goword:${userId}`);
    this.version(2).stores({
      users: 'id, sync_state',
      reading_logs: 'id,user_id,target_date,status,sync_state',
      notes: 'id,user_id,log_id,batch_id,task_date,sync_state',
      sync_queue: 'id,entity_type,entity_id,client_timestamp',
      meta: 'key',
    });
  }
}

let dbInstance: GoWordDb | null = null;
let currentUserId: string | null = null;

export function getLocalDb(userId: string): GoWordDb {
  if (dbInstance && currentUserId === userId) return dbInstance;
  dbInstance = new GoWordDb(userId);
  currentUserId = userId;
  return dbInstance;
}

export function syncKey(entityType: DbSyncQueue['entity_type'], entityId: string): string {
  return `${entityType}:${entityId}`;
}

export async function getMeta(db: GoWordDb, key: string): Promise<string | null> {
  const row = await db.meta.get(key);
  return row?.value ?? null;
}

export async function setMeta(db: GoWordDb, key: string, value: string): Promise<void> {
  await db.meta.put({
    key,
    value,
    updated_at: new Date().toISOString(),
  });
}

export function closeLocalDb() {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
    currentUserId = null;
  }
}
