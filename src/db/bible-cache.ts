import Dexie, { type Table } from 'dexie';

export type BibleTranslation = 'kjv' | 'web';

export interface BibleChapterRecord {
  id: string;
  translation: BibleTranslation;
  book: string;
  chapter: number;
  verses: string[];
  cachedAt: string;
}

class BibleDb extends Dexie {
  chapters!: Table<BibleChapterRecord, string>;

  constructor() {
    super('goword-bible');
    this.version(1).stores({
      chapters: 'id,translation,book,chapter',
    });
  }
}

let instance: BibleDb | null = null;

export function getBibleDb(): BibleDb {
  if (instance) return instance;
  instance = new BibleDb();
  return instance;
}

export async function getCachedChapter(
  translation: BibleTranslation,
  book: string,
  chapter: number,
): Promise<string[] | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const record = await getBibleDb().chapters.get(
      `${translation}:${book}:${chapter}`,
    );
    return record ? record.verses : null;
  } catch {
    return null;
  }
}

export async function putCachedChapter(
  translation: BibleTranslation,
  book: string,
  chapter: number,
  verses: string[],
): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    await getBibleDb().chapters.put({
      id: `${translation}:${book}:${chapter}`,
      translation,
      book,
      chapter,
      verses,
      cachedAt: new Date().toISOString(),
    });
  } catch {
    // Caching is best-effort; the caller can still render from memory.
  }
}