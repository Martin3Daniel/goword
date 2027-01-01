import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const dataDir = path.join(process.cwd(), 'public/data/bible');

describe('bible data', () => {
  it('contains all 66 books with Genesis through Revelation', () => {
    const index = JSON.parse(fs.readFileSync(path.join(dataDir, 'index.json'), 'utf8'));
    expect(index.books).toHaveLength(66);
    expect(index.books[0].key).toBe('genesis');
    expect(index.books[index.books.length - 1].key).toBe('revelation');
    expect(index.totalBooks).toBe(66);
  });

  it('loads real Genesis chapter text', () => {
    const genesis = JSON.parse(fs.readFileSync(path.join(dataDir, 'genesis.json'), 'utf8'));
    expect(genesis['1']).toBeTruthy();
    expect(genesis['1'][0]).toContain('In the beginning God created');
    expect(genesis['50'].length).toBeGreaterThan(0);
  });

  it('loads Revelation chapter text', () => {
    const revelation = JSON.parse(fs.readFileSync(path.join(dataDir, 'revelation.json'), 'utf8'));
    expect(revelation['22']).toBeTruthy();
    expect(revelation['22'][0]).toBeTruthy();
  });

  it('covers 1,189 chapters across the corpus', () => {
    const index = JSON.parse(fs.readFileSync(path.join(dataDir, 'index.json'), 'utf8'));
    expect(index.totalChapters).toBe(1189);
    expect(index.totalVerses).toBeGreaterThan(30000);
  });
});