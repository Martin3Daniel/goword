import { BIBLE_BOOKS } from '@/data/bible-index';
import { bookKeyFor, humanBookName, parseRef } from './books';
import { getCachedChapter, putCachedChapter, type BibleTranslation } from '@/db/bible-cache';

export interface BibleBookMeta {
  key: string;
  name: string;
  chapters: number;
}

export class BibleUnavailableError extends Error {
  constructor(message = 'The Bible chapter could not be loaded. Check your connection and try again.') {
    super(message);
    this.name = 'BibleUnavailableError';
  }
}

export const BIBLE_TRANSLATIONS: { value: BibleTranslation; label: string }[] = [
  { value: 'kjv', label: 'King James Version (KJV)' },
  { value: 'web', label: 'World English Bible (WEB)' },
];

const memory = new Map<string, string[]>();

const cacheKey = (translation: BibleTranslation, book: string, chapter: number) =>
  `${translation}:${book}:${chapter}`;

export function listBooks(): BibleBookMeta[] {
  return BIBLE_BOOKS;
}

export function bookMeta(key: string): BibleBookMeta | undefined {
  return BIBLE_BOOKS.find((b) => b.key === key);
}

export function parseChapterRef(ref: string): { book: string; chapter: number } | null {
  const parsed = parseRef(ref);
  const meta = bookMeta(parsed.bookKey);
  if (!meta) return null;
  return { book: meta.key, chapter: parsed.chapter };
}

async function fetchBookBook(key: string): Promise<Record<string, string[]>> {
  const res = await fetch(`/data/bible/${encodeURIComponent(key)}.json`, {
    cache: 'force-cache',
  });
  if (!res.ok) throw new BibleUnavailableError();
  return (await res.json()) as Record<string, string[]>;
}

async function fetchWebChapter(
  book: string,
  chapter: number,
): Promise<string[]> {
  const name = humanBookName(book);
  const url =
    'https://bible-api.com/' +
    encodeURIComponent(name.replace(/\s+/g, '+')) +
    `?chapter=${chapter}&translation=web`;
  const res = await fetch(url, { cache: 'force-cache' });
  if (!res.ok) throw new BibleUnavailableError();
  const data = (await res.json()) as {
    verses?: Array<{ text: string; verse?: number }>;
  };
  if (!data.verses?.length) throw new BibleUnavailableError();
  return data.verses.map((v) => v.text.trim()).filter(Boolean);
}

export async function getChapter(
  book: string,
  chapter: number,
  translation: BibleTranslation = 'kjv',
): Promise<string[]> {
  const key = cacheKey(translation, book, chapter);
  const cached = memory.get(key);
  if (cached) return cached;

  const stored = await getCachedChapter(translation, book, chapter);
  if (stored) {
    memory.set(key, stored);
    return stored;
  }

  let verses: string[] | null = null;
  try {
    if (translation === 'kjv') {
      const bookData = await fetchBookBook(book);
      verses = bookData[String(chapter)] || null;
    } else {
      verses = await fetchWebChapter(book, chapter);
    }
  } catch {
    verses = null;
  }

  if (!verses || !verses.length) {
    const fallback =
      translation === 'web'
        ? await getCachedChapter('kjv', book, chapter).catch(() => null)
        : null;
    if (fallback) {
      memory.set(key, fallback);
      return fallback;
    }
    throw new BibleUnavailableError();
  }

  memory.set(key, verses);
  await putCachedChapter(translation, book, chapter, verses);
  return verses;
}

export async function preloadBook(
  book: string,
  translation: BibleTranslation = 'kjv',
): Promise<void> {
  if (translation !== 'kjv') return;
  try {
    const data = await fetchBookBook(book);
    await Promise.all(
      Object.entries(data).map(([chapter, verses]) =>
        putCachedChapter(translation, book, Number(chapter), verses),
      ),
    );
  } catch {
    // Preloading is optional; the reader will fetch the chapter on demand.
  }
}

export function refToChapter(ref: string): { book: string; chapter: number } | null {
  return parseChapterRef(ref);
}

export function chapterRef(book: string, chapter: number): string {
  return `${humanBookName(book)} ${chapter}`;
}

export { bookKeyFor, parseRef };