// syncManager.js — Background sync manager with exponential backoff and LWW reconciliation.
// Works with any RemoteAdapter implementing push(record) and pullSince(since).

export function createSyncManager({ db, remote, onStateChange, backoffBaseMs = 500, backoffMaxMs = 30000, sleep = ms => new Promise(r => setTimeout(r, ms)) }) {
  let state = 'synced';
  let flushing = false;
  let online = (typeof navigator === 'undefined') || navigator.onLine !== false;
  let abortFlush = false;

  const setState = s => { state = s; if (onStateChange) onStateChange(s); };
  const isOnlineNow = () => (typeof navigator === 'undefined') || navigator.onLine !== false;

  function recomputeState() {
    if (!isOnlineNow()) return 'offline';
    const q = db.queueCount();
    if (q > 0) return 'queued';
    if (flushing) return 'syncing';
    return 'synced';
  }

  async function pushEntry(entry) {
    const payload = JSON.parse(entry.payload_json);
    await remote.push({
      entity_type: entry.entity_type,
      entity_id: entry.entity_id,
      record: payload
    });
  }

  async function markEntitySynced(entity_type, entity_id) {
    const local = db.findRecord(entity_type, entity_id);
    if (local && local.sync_state === 'queued') {
      local.sync_state = 'synced';
      await db.importEntity(entity_type, local);
    }
  }

  async function flushQueue() {
    if (flushing) return;
    flushing = true;
    abortFlush = false;
    setState(recomputeState());

    try {
      while (true) {
        const queue = db.getQueue();
        if (queue.length === 0) break;
        const entry = queue[0];
        try {
          await pushEntry(entry);
          db.dequeue(entry.id);
          await markEntitySynced(entry.entity_type, entry.entity_id);
        } catch (err) {
          entry.retry_count += 1;
          db.updateQueueRetry(entry.id, entry.retry_count);
          if (abortFlush) break;
          const delay = Math.min(backoffBaseMs * Math.pow(2, entry.retry_count - 1), backoffMaxMs);
          await sleep(delay);
          if (!isOnlineNow()) break;
        }
      }
      await pullDelta();
    } finally {
      flushing = false;
      setState(recomputeState());
    }
  }

  async function pullDelta() {
    if (!isOnlineNow()) return;
    const since = db.getMeta('lastSyncAt') || '1970-01-01T00:00:00.000Z';
    try {
      const remoteRecords = await remote.pullSince(since);
      if (remoteRecords && remoteRecords.length) {
        let maxUpdated = since;
        for (const rec of remoteRecords) {
          const local = db.findRecord(rec.entity_type, rec.entity_id);
          if (!local) {
            await db.importEntity(rec.entity_type, rec);
          } else if (rec.updated_at > local.updated_at) {
            await db.importEntity(rec.entity_type, rec);
          }
          if (rec.updated_at > maxUpdated) maxUpdated = rec.updated_at;
        }
        await db.setMeta('lastSyncAt', maxUpdated);
      }
    } catch { /* ignore pull errors; backoff is queue-based */ }
  }

  async function triggerSync(priority = false) {
    if (!isOnlineNow()) return;
    if (priority) { await flushQueue(); }
    else { setTimeout(() => flushQueue(), 300); }
  }

  function wireTriggers() {
    if (typeof window === 'undefined') return;
    window.addEventListener('online', () => { online = true; triggerSync(); });
    window.addEventListener('offline', () => { online = false; setState('offline'); });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        if (isOnlineNow()) triggerSync();
      }
    });
  }

  // Exposed API
  const mgr = {
    start() { wireTriggers(); setState(recomputeState()); },
    getState() { return state; },
    async syncNow() { await triggerSync(true); },
    stopFlush() { abortFlush = true; }
  };

  return mgr;
}

// ---------- Mock Remote Adapter (for local dev / testing) ----------
const MOCK_KEY = 'goword.remote';

export function createMockRemote({ latencyMs = 50, failureRate = 0, persist = true }) {
  const storage = persist
    ? { load: () => { try { return JSON.parse(localStorage.getItem(MOCK_KEY) || '{}'); } catch { return {}; } },
       save: o => localStorage.setItem(MOCK_KEY, JSON.stringify(o)) }
    : { load: () => {}, save: () => {} };

  async function withLatency(promise) {
    if (latencyMs > 0) await new Promise(r => setTimeout(r, latencyMs));
    return promise;
  }

  async function push({ entity_type, entity_id, record }) {
    if (failureRate > 0 && Math.random() < failureRate) throw new Error('simulated failure');
    const store = storage.load();
    const key = `${entity_type}:${entity_id}`;
    store[key] = { ...record, entity_type, entity_id, server_updated_at: record.updated_at };
    storage.save(store);
    return { ok: true };
  }

  async function pullSince(since) {
    if (failureRate > 0 && Math.random() < failureRate) throw new Error('simulated failure');
    const store = storage.load();
    return Object.values(store)
      .filter(r => r.server_updated_at && r.server_updated_at > since)
      .sort((a,b) => a.server_updated_at.localeCompare(b.server_updated_at));
  }

  return { push, pullSince };
}
