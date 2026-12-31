// bibleData.js — Local-first Bible data layer (KJV / WEB, public domain).
// Loads the chosen translation once and caches it in IndexedDB for offline use.
// Both sources are normalized to { [bookKey]: { [chapter]: [verses] } }.

const BASE = 'data/';
const SOURCE_URL = { kjv: 'bible-kjv.json', web: 'bible-web.json' };
const DB_NAME = 'goword';
const DB_VERSION = 1;
const STORE = 'bible-cache';

let bibles = {};   // translation -> normalized dataset
let loadPromises = {}; // translation -> promise

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function cacheId(translation) { return `bible:${translation}`; }

async function loadFromIndexedDB(translation) {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE, 'readonly');
    const res = await new Promise((resolve, reject) => {
      const r = tx.objectStore(STORE).get(cacheId(translation));
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    db.close();
    return res?.data || null;
  } catch { return null; }
}

async function saveToIndexedDB(translation, data) {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE, 'readwrite');
    await new Promise((resolve, reject) => {
      const r = tx.objectStore(STORE).put({ id: cacheId(translation), data });
      r.onsuccess = resolve;
      r.onerror = reject;
    });
    db.close();
  } catch { /* ignore */ }
}

// Normalize WEB (array of books) into the KJV object shape.
function normalizeWeb(source) {
  const out = {};
  for (const book of source) {
    const key = bookKeyFor(book.name || book.abbrev);
    const chapters = {};
    for (let i = 0; i < book.chapters.length; i++) {
      chapters[String(i + 1)] = Array.isArray(book.chapters[i]) ? book.chapters[i] : [String(book.chapters[i])];
    }
    out[key] = chapters;
  }
  return out;
}

async function loadSource(translation) {
  const url = BASE + SOURCE_URL[translation];
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Bible fetch failed (${translation}): ${res.status}`);
  const raw = await res.json();
  const normalized = translation === 'web' ? normalizeWeb(raw) : raw;
  await saveToIndexedDB(translation, normalized);
  return normalized;
}

export async function loadBible(translation = 'kjv') {
  if (!SOURCE_URL[translation]) translation = 'kjv';
  if (bibles[translation]) return bibles[translation];
  if (loadPromises[translation]) return loadPromises[translation];
  loadPromises[translation] = (async () => {
    try {
      const cached = await loadFromIndexedDB(translation);
      if (cached) { bibles[translation] = cached; return cached; }
    } catch { /* ignore */ }
    const data = await loadSource(translation);
    bibles[translation] = data;
    return data;
  })();
  return loadPromises[translation];
}

export async function loadBibleIndex() {
  const res = await fetch(BASE + 'bible-kjv-index.json');
  if (!res.ok) throw new Error(`Bible index fetch failed: ${res.status}`);
  return res.json();
}

export function getChapter(bookKey, chapter, translation = 'kjv') {
  const book = bibles[translation]?.[bookKey];
  if (!book) return null;
  return book[String(chapter)] || null;
}

export function chapterCount(bookKey, translation = 'kjv') {
  return bibles[translation]?.[bookKey] ? Object.keys(bibles[translation][bookKey]).length : 0;
}

// Map a human book name (e.g. "1 Samuel", "Psalms") to the JSON key ("1samuel", "psalms").
export function bookKeyFor(name) {
  return String(name).toLowerCase().replace(/\s+/g, '').replace(/[^a-z0-9]/g, '');
}
