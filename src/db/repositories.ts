import type { DbNote, DbReadingLog, DbSyncQueue, DbUser, GoWordDb } from './local';
import { syncKey } from './local';

type EntityType = DbSyncQueue['entity_type'];

function nowIso(): string {
  return new Date().toISOString();
}

async function enqueue(
  db: GoWordDb,
  entityType: EntityType,
  entityId: string,
  operation: DbSyncQueue['operation'],
  payload: unknown,
  timestamp: string,
): Promise<void> {
  const id = syncKey(entityType, entityId);
  const existing = await db.sync_queue.get(id);
  const entry: DbSyncQueue = {
    id,
    entity_type: entityType,
    entity_id: entityId,
    operation,
    payload_json: JSON.stringify(payload),
    client_timestamp: timestamp,
    retry_count: existing?.retry_count ?? 0,
    updated_at: timestamp,
  };
  await db.sync_queue.put(entry);
}

export async function recordUser(db: GoWordDb, user: DbUser): Promise<DbUser> {
  const timestamp = nowIso();
  return db.transaction('rw', db.users, db.sync_queue, async () => {
    const existing = await db.users.get(user.id);
    const record: DbUser = { ...user, updated_at: timestamp, sync_state: 'queued' };
    await db.users.put(record);
    await enqueue(db, 'User', user.id, existing ? 'UPDATE' : 'INSERT', record, timestamp);
    return record;
  });
}

export async function recordReadingLog(
  db: GoWordDb,
  log: DbReadingLog,
): Promise<DbReadingLog> {
  const timestamp = nowIso();
  return db.transaction('rw', db.reading_logs, db.sync_queue, async () => {
    const existing = await db.reading_logs.get(log.id);
    const record: DbReadingLog = { ...log, updated_at: timestamp, sync_state: 'queued' };
    await db.reading_logs.put(record);
    await enqueue(
      db,
      'ReadingLog',
      log.id,
      existing ? 'UPDATE' : 'INSERT',
      record,
      timestamp,
    );
    return record;
  });
}

export async function recordNote(db: GoWordDb, note: DbNote): Promise<DbNote> {
  const timestamp = nowIso();
  return db.transaction('rw', db.notes, db.sync_queue, async () => {
    const existing = await db.notes.get(note.id);
    const record: DbNote = { ...note, updated_at: timestamp, sync_state: 'queued' };
    await db.notes.put(record);
    await enqueue(
      db,
      'Note',
      note.id,
      existing ? 'UPDATE' : 'INSERT',
      record,
      timestamp,
    );
    return record;
  });
}

export async function updateNote(
  db: GoWordDb,
  noteId: string,
  patch: Partial<DbNote>,
): Promise<DbNote | null> {
  const timestamp = nowIso();
  return db.transaction('rw', db.notes, db.sync_queue, async () => {
    const existing = await db.notes.get(noteId);
    if (!existing) return null;
    const record: DbNote = {
      ...existing,
      ...patch,
      updated_at: timestamp,
      sync_state: 'queued',
    };
    await db.notes.put(record);
    await enqueue(db, 'Note', noteId, 'UPDATE', record, timestamp);
    return record;
  });
}

export async function deleteNote(db: GoWordDb, noteId: string): Promise<boolean> {
  const timestamp = nowIso();
  return db.transaction('rw', db.notes, db.sync_queue, async () => {
    const existing = await db.notes.get(noteId);
    if (!existing) return false;
    await db.notes.delete(noteId);
    await enqueue(
      db,
      'Note',
      noteId,
      'DELETE',
      { id: noteId, user_id: existing.user_id },
      timestamp,
    );
    return true;
  });
}

export async function importUser(db: GoWordDb, user: DbUser): Promise<void> {
  await db.users.put({ ...user, sync_state: 'synced' });
}

export async function importReadingLog(db: GoWordDb, log: DbReadingLog): Promise<void> {
  await db.reading_logs.put({ ...log, sync_state: 'synced' });
}

export async function importNote(db: GoWordDb, note: DbNote): Promise<void> {
  await db.notes.put({ ...note, sync_state: 'synced' });
}