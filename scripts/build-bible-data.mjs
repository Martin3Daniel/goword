import fs from 'node:fs';
import path from 'node:path';

const src = 'C:/Users/Admin/goword-static-backup/data/bible-kjv.json';
const outDir = path.resolve('public/data/bible');
fs.mkdirSync(outDir, { recursive: true });

const bible = JSON.parse(fs.readFileSync(src, 'utf8'));
const prettyNames = {
  psalms: 'Psalms',
  songofsolomon: 'Song of Solomon',
  '1samuel': '1 Samuel',
  '2samuel': '2 Samuel',
  '1kings': '1 Kings',
  '2kings': '2 Kings',
  '1chronicles': '1 Chronicles',
  '2chronicles': '2 Chronicles',
  '1thessalonians': '1 Thessalonians',
  '2thessalonians': '2 Thessalonians',
  '1timothy': '1 Timothy',
  '2timothy': '2 Timothy',
};

const index = [];
let totalChapters = 0;
let totalVerses = 0;

for (const [key, chapters] of Object.entries(bible)) {
  const toName = (key) => {
    const spaced = key
      .replace(/(\d)([a-z])/g, '$1 $2')
      .replace(/([a-z])([A-Z])/g, '$1 $2');
    return spaced
      .split(' ')
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
  };

  const name = prettyNames[key] || toName(key);
  const clean = {};
  let chapCount = 0;
  let verseCount = 0;
  for (const [n, verses] of Object.entries(chapters)) {
    clean[n] = verses;
    chapCount += 1;
    verseCount += verses.length;
  }
  fs.writeFileSync(path.join(outDir, `${key}.json`), JSON.stringify(clean));
  index.push({ key, name, chapters: chapCount, verses: verseCount });
  totalChapters += chapCount;
  totalVerses += verseCount;
}

fs.writeFileSync(
  path.join(outDir, 'index.json'),
  JSON.stringify(
    { translation: 'KJV', totalBooks: index.length, totalChapters, totalVerses, books: index },
    null,
    0,
  ),
);

console.log(
  JSON.stringify({ books: index.length, chapters: totalChapters, verses: totalVerses }),
);