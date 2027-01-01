import { describe, expect, it } from 'vitest';
import type { DbNote } from '@/db/local';
import {
  buildCompiledSummary,
  ensureCompiledNote,
  groupLearnsByBatch,
  refToParts,
} from '@/services/learns';

function note(over: Partial<DbNote>): DbNote {
  const now = '2026-12-31T10:00:00.000Z';
  return {
    id: `n-${Math.random()}`,
    user_id: 'u1',
    log_id: null,
    input_mode: 'typed',
    raw_transcript: null,
    filtered_text: '',
    book_chapter_ref: null,
    book: null,
    chapter: null,
    batch_id: 'batch-1',
    task_date: '2026-12-31',
    batch_range: 'Genesis 1–2',
    is_compiled: false,
    created_at: now,
    updated_at: now,
    sync_state: 'queued',
    ...over,
  };
}

function fakeDb(notes: DbNote[]) {
  return {
    notes: {
      where: (field: string) => ({
        equals: (value: string) => ({
          toArray: async () => notes.filter((n) => (field === 'batch_id' ? n.batch_id === value : true)),
        }),
      }),
      add: async (n: DbNote) => {
        notes.push(n);
      },
      put: async (n: DbNote) => {
        const i = notes.findIndex((x) => x.id === n.id);
        if (i >= 0) notes[i] = n;
        else notes.push(n);
      },
    },
  } as any;
}

describe('learns: chapter tagging', () => {
  it('parses a single-chapter reference', () => {
    expect(refToParts('Genesis 1')).toEqual({ book: 'Genesis', chapter: 1 });
    expect(refToParts('1 Samuel 16')).toEqual({ book: '1 Samuel', chapter: 16 });
    expect(refToParts(null)).toBeNull();
  });

  it('returns null for a batch range (not a single chapter)', () => {
    expect(refToParts('Genesis 1–5')).toBeNull();
  });
});

describe('learns: compiled batch summary', () => {
  it('combines individual chapter Learns into one batch summary', () => {
    const entries = [
      note({ id: 'a', book_chapter_ref: 'Genesis 1', filtered_text: 'God created everything.' }),
      note({ id: 'b', book_chapter_ref: 'Genesis 2', filtered_text: 'The earth was formed.' }),
    ];
    const summary = buildCompiledSummary(entries, 'Genesis 1–2', '2026-12-31');
    expect(summary).toContain('Genesis 1–2 — compiled learn log');
    expect(summary).toContain('Genesis 1');
    expect(summary).toContain('Genesis 2');
    expect(summary).toContain('God created everything.');
    expect(summary).toContain('Compiled from 2 learns.');
  });

  it('creates a compiled note once and updates it in place', async () => {
    const notes = [
      note({ id: 'a', book_chapter_ref: 'Genesis 1', filtered_text: 'First point.' }),
    ];
    const db = fakeDb(notes);
    const first = await ensureCompiledNote(db, {
      batchId: 'batch-1',
      range: 'Genesis 1–2',
      taskDate: '2026-12-31',
    });
    expect(first?.is_compiled).toBe(true);
    expect(first?.filtered_text).toContain('First point.');

    notes.push(note({ id: 'b', book_chapter_ref: 'Genesis 2', filtered_text: 'Second point.' }));
    const second = await ensureCompiledNote(db, {
      batchId: 'batch-1',
      range: 'Genesis 1–2',
      taskDate: '2026-12-31',
    });
    expect(second?.id).toBe(first?.id);
    expect(second?.filtered_text).toContain('Second point.');
    expect(notes.filter((n) => n.is_compiled)).toHaveLength(1);
  });

  it('groups entries by batch and keeps the compiled entry separate', () => {
    const groups = groupLearnsByBatch([
      note({ id: 'a', batch_id: 'b1', book_chapter_ref: 'Genesis 1', filtered_text: 'one' }),
      note({ id: 'c', batch_id: 'b1', is_compiled: true, filtered_text: 'summary', book_chapter_ref: 'Genesis 1–2' }),
      note({ id: 'b', batch_id: 'b2', book_chapter_ref: 'Exodus 1', filtered_text: 'other' }),
    ]);
    expect(groups).toHaveLength(2);
    const b1 = groups.find((g) => g.batchId === 'b1')!;
    expect(b1.entries.map((e) => e.id)).toEqual(['a']);
    expect(b1.compiled?.id).toBe('c');
  });
});