// db.js — Local-first storage layer (localStorage-backed, ES module)
// Tables: User, ReadingLog, Note, SyncQueue, Meta.
// Entity record fields: id, created_at, updated_at (+table-specific fields).
// Every local mutation (INSERT or UPDATE) is also enqueued in SyncQueue.
const PREFIX = 'goword';

function nowISO() { return new Date().toISOString(); }
function genId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return 'id-' + Math.random().toString(36).slice(2) + '-' + Date.now().toString(36);
}

function storageFor(table) {
  return {
    load() {
      try { return JSON.parse(localStorage.getItem(`${PREFIX}.${table}`) || '[]'); } catch { return []; }
    },
    save(rows) { localStorage.setItem(`${PREFIX}.${table}`, JSON.stringify(rows)); }
  };
}

const tables = {
  User: storageFor('User'),
  ReadingLog: storageFor('ReadingLog'),
  Note: storageFor('Note'),
  SyncQueue: storageFor('SyncQueue'),
  Meta: storageFor('Meta')
};

function allRows(table) { return tables[table].load(); }
function saveRows(table, rows) { tables[table].save(rows); }
function findRow(rows, id) { return rows.find(r => r.id === id); }

function makeRecord(data) {
  return { ...data, created_at: data.created_at || nowISO(), updated_at: nowISO() };
}

export const db = {
  // ---------- User ----------
  getUsers() { return allRows('User'); },
  getUser(id) { return findRow(allRows('User'), id) || null; },
  getUserByProvider(providerId) { return allRows('User').find(u => u.oauth_provider_id === providerId) || null; },
  getCurrentUser() {
    const id = this.getMeta('currentUserId');
    return id ? this.getUser(id) : null;
  },
  async upsertUser(user) {
    const rows = allRows('User');
    const existing = findRow(rows, user.id) || null;
    const record = makeRecord({ ...user, id: existing ? existing.id : user.id || genId() });
    if (existing) {
      const idx = rows.indexOf(existing);
      rows[idx] = record;
    } else {
      rows.push(record);
    }
    saveRows('User', rows);
    await this.setMeta('currentUserId', record.id);
    return record;
  },

  // ---------- ReadingLog ----------
  getLogs(filter = {}) {
    let rows = allRows('ReadingLog');
    if (filter.user_id) rows = rows.filter(l => l.user_id === filter.user_id);
    if (filter.target_date) rows = rows.filter(l => l.target_date === filter.target_date);
    if (filter.status) rows = rows.filter(l => l.status === filter.status);
    return rows;
  },
  getLog(id) { return findRow(allRows('ReadingLog'), id) || null; },
  async upsertLog(log) {
    const rows = allRows('ReadingLog');
    const existing = findRow(rows, log.id) || null;
    const isNew = !existing && !log.id;
    const record = makeRecord({ ...log, id: existing ? existing.id : log.id || genId() });
    if (existing) {
      rows[rows.indexOf(existing)] = record;
    } else {
      rows.push(record);
    }
    saveRows('ReadingLog', rows);
    if (record.sync_state === 'queued') await this.enqueueEntity('ReadingLog', record.id, isNew ? 'INSERT' : 'UPDATE', record);
    return record;
  },

  // ---------- Note ----------
  getNotes(filter = {}) {
    let rows = allRows('Note');
    if (filter.user_id) rows = rows.filter(n => n.user_id === filter.user_id);
    if (filter.log_id) rows = rows.filter(n => n.log_id === filter.log_id);
    return rows;
  },
  getNote(id) { return findRow(allRows('Note'), id) || null; },
  async upsertNote(note) {
    const rows = allRows('Note');
    const existing = findRow(rows, note.id) || null;
    const record = makeRecord({ ...note, id: existing ? existing.id : note.id || genId() });
    if (existing) {
      rows[rows.indexOf(existing)] = record;
    } else {
      rows.push(record);
    }
    saveRows('Note', rows);
    if (record.sync_state === 'queued') await this.enqueueEntity('Note', record.id, existing ? 'UPDATE' : 'INSERT', record);
    return record;
  },

  // ---------- SyncQueue (local outbox only) ----------
  getQueue() {
    return allRows('SyncQueue')
      .slice()
      .sort((a, b) => a.client_timestamp.localeCompare(b.client_timestamp));
  },
  queueCount() { return allRows('SyncQueue').length; },
  enqueueEntity(entity_type, entity_id, operation, payload) {
    const rows = allRows('SyncQueue');
    const idx = rows.findIndex(r => r.entity_type === entity_type && r.entity_id === entity_id);
    if (idx >= 0) {
      rows[idx].operation = operation;
      rows[idx].payload_json = JSON.stringify(payload);
      rows[idx].client_timestamp = nowISO();
      rows[idx].updated_at = nowISO();
      saveRows('SyncQueue', rows);
      return rows[idx];
    }
    const record = makeRecord({
      entity_type, entity_id, operation,
      payload_json: JSON.stringify(payload),
      client_timestamp: nowISO(), retry_count: 0
    });
    rows.push(record);
    saveRows('SyncQueue', rows);
    return record;
  },
  getQueueEntry(entity_type, entity_id) {
    return allRows('SyncQueue').find(r => r.entity_type === entity_type && r.entity_id === entity_id) || null;
  },
  findRecord(entity_type, entity_id) {
    const tablesByType = { User: 'getUser', ReadingLog: 'getLog', Note: 'getNote' };
    const get = tablesByType[entity_type];
    if (!get) return null;
    return this[get](entity_id) || null;
  },
  async importEntity(entity_type, record) {
    // Insert a remote-imported record without enqueueing it in the outbox.
    const rows = allRows(entity_type);
    const existing = findRow(rows, record.id) || null;
    const rec = makeRecord({ ...record, id: record.id, sync_state: 'synced' });
    if (existing) rows[rows.indexOf(existing)] = rec;
    else rows.push(rec);
    saveRows(entity_type, rows);
    return rec;
  },
  dequeue(id) {
    const rows = allRows('SyncQueue').filter(r => r.id !== id);
    saveRows('SyncQueue', rows);
  },
  updateQueueRetry(id, retry_count) {
    const rows = allRows('SyncQueue');
    const row = findRow(rows, id);
    if (row) { row.retry_count = retry_count; row.updated_at = nowISO(); saveRows('SyncQueue', rows); }
  },

  // ---------- Meta ----------
  getMeta(key) {
    const row = allRows('Meta').find(r => r.key === key);
    return row ? row.value : null;
  },
  async setMeta(key, value) {
    const rows = allRows('Meta');
    const idx = rows.findIndex(r => r.key === key);
    const record = makeRecord({ key, value });
    if (idx >= 0) { rows[idx] = record; }
    else rows.push(record);
    saveRows('Meta', rows);
    return record;
  },

  // ---------- Backup ----------
  exportAll() {
    return {
      User: allRows('User'),
      ReadingLog: allRows('ReadingLog'),
      Note: allRows('Note'),
      SyncQueue: allRows('SyncQueue'),
      Meta: allRows('Meta')
    };
  },
  importAll(data) {
    ['User', 'ReadingLog', 'Note', 'SyncQueue', 'Meta'].forEach(t => {
      if (data[t]) saveRows(t, data[t]);
    });
  },
  clearAll() {
    Object.keys(tables).forEach(t => localStorage.removeItem(`${PREFIX}.${t}`));
  }
};
