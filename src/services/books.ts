// books.ts — Canonical book list + reading-plan position helpers.
const BOOKS = [
  { name: 'Genesis', chapters: 50 }, { name: 'Exodus', chapters: 40 },
  { name: 'Leviticus', chapters: 27 }, { name: 'Numbers', chapters: 36 },
  { name: 'Deuteronomy', chapters: 34 }, { name: 'Joshua', chapters: 24 },
  { name: 'Judges', chapters: 21 }, { name: 'Ruth', chapters: 4 },
  { name: '1 Samuel', chapters: 31 }, { name: '2 Samuel', chapters: 24 },
  { name: '1 Kings', chapters: 22 }, { name: '2 Kings', chapters: 25 },
  { name: '1 Chronicles', chapters: 29 }, { name: '2 Chronicles', chapters: 36 },
  { name: 'Ezra', chapters: 10 }, { name: 'Nehemiah', chapters: 13 },
  { name: 'Esther', chapters: 10 }, { name: 'Job', chapters: 42 },
  { name: 'Psalms', chapters: 150 }, { name: 'Proverbs', chapters: 31 },
  { name: 'Ecclesiastes', chapters: 12 }, { name: 'Song of Solomon', chapters: 8 },
  { name: 'Isaiah', chapters: 66 }, { name: 'Jeremiah', chapters: 52 },
  { name: 'Lamentations', chapters: 5 }, { name: 'Ezekiel', chapters: 48 },
  { name: 'Daniel', chapters: 12 }, { name: 'Hosea', chapters: 14 },
  { name: 'Joel', chapters: 3 }, { name: 'Amos', chapters: 9 },
  { name: 'Obadiah', chapters: 1 }, { name: 'Jonah', chapters: 4 },
  { name: 'Micah', chapters: 7 }, { name: 'Nahum', chapters: 3 },
  { name: 'Habakkuk', chapters: 3 }, { name: 'Zephaniah', chapters: 3 },
  { name: 'Haggai', chapters: 2 }, { name: 'Zechariah', chapters: 14 },
  { name: 'Malachi', chapters: 4 },
  { name: 'Matthew', chapters: 28 }, { name: 'Mark', chapters: 16 },
  { name: 'Luke', chapters: 24 }, { name: 'John', chapters: 21 },
  { name: 'Acts', chapters: 28 }, { name: 'Romans', chapters: 16 },
  { name: '1 Corinthians', chapters: 16 }, { name: '2 Corinthians', chapters: 13 },
  { name: 'Galatians', chapters: 6 }, { name: 'Ephesians', chapters: 6 },
  { name: 'Philippians', chapters: 4 }, { name: 'Colossians', chapters: 4 },
  { name: '1 Thessalonians', chapters: 5 }, { name: '2 Thessalonians', chapters: 3 },
  { name: '1 Timothy', chapters: 6 }, { name: '2 Timothy', chapters: 4 },
  { name: 'Titus', chapters: 3 }, { name: 'Philemon', chapters: 1 },
  { name: 'Hebrews', chapters: 13 }, { name: 'James', chapters: 5 },
  { name: '1 Peter', chapters: 5 }, { name: '2 Peter', chapters: 3 },
  { name: '1 John', chapters: 5 }, { name: '2 John', chapters: 1 },
  { name: '3 John', chapters: 1 }, { name: 'Jude', chapters: 1 },
  { name: 'Revelation', chapters: 22 },
];

export interface Book {
  name: string;
  chapters: number;
}

export interface PlanPosition {
  book: number;
  chapter: number;
}

export function allBooks(): Book[] {
  return BOOKS;
}

export function bookAt(index: number): Book | null {
  return BOOKS[index] || null;
}

export function refFor(bookIndex: number, chapter: number): string {
  return `${BOOKS[bookIndex].name} ${chapter}`;
}

export function lastBookIndex(): number {
  return BOOKS.length - 1;
}

// Advance the plan position forward by `count` chapters.
// Returns assigned refs and the new position.
export function advancePlan(
  position: PlanPosition,
  count: number,
): { assigned: string[]; position: PlanPosition } {
  const assigned: string[] = [];
  let book = position.book;
  let chapter = position.chapter;
  const cap = lastBookIndex();
  while (assigned.length < count && book <= cap) {
    const bookInfo = BOOKS[book];
    const remainingInBook = bookInfo.chapters - chapter + 1;
    const take = Math.min(remainingInBook, count - assigned.length);
    for (let i = 0; i < take; i++) {
      assigned.push(refFor(book, chapter + i));
    }
    chapter += take;
    if (chapter > bookInfo.chapters) {
      book += 1;
      chapter = 1;
    }
  }
  if (book > cap) {
    book = cap;
    chapter = BOOKS[cap].chapters;
  }
  return { assigned, position: { book, chapter } };
}

export function bookKeyFor(name: string): string {
  return String(name)
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[^a-z0-9]/g, '');
}

export function parseRef(ref: string): { bookKey: string; chapter: number } {
  const m = String(ref || '').match(/^(.*?)\s+(\d+)$/);
  if (!m) return { bookKey: 'genesis', chapter: 1 };
  return {
    bookKey: bookKeyFor(m[1]),
    chapter: parseInt(m[2], 10),
  };
}

export function humanBookName(key: string): string {
  const b = BOOKS.find((x) => bookKeyFor(x.name) === key);
  return b ? b.name : key.charAt(0).toUpperCase() + key.slice(1);
}

export function refForBookKey(bookKey: string, chapter: number): string {
  return `${humanBookName(bookKey)} ${chapter}`;
}

export function planPositionFromRef(ref: string): PlanPosition | null {
  const parsed = parseRef(ref);
  const index = BOOKS.findIndex((book) => bookKeyFor(book.name) === parsed.bookKey);
  if (index < 0) return null;
  return { book: index, chapter: parsed.chapter };
}
