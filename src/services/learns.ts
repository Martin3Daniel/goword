import type { DbNote } from '@/db/local';

export interface BatchGroup {
  batchId: string;
  taskDate: string;
  range: string;
  entries: DbNote[];
  compiled: DbNote | null;
}

export interface RefParts {
  book: string;
  chapter: number;
}

export function refToParts(ref: string | null | undefined): RefParts | null {
  if (!ref) return null;
  const match = String(ref).trim().match(/^(.*?)\s+(\d+)$/);
  if (!match) return null;
  const chapter = Number(match[2]);
  if (!Number.isFinite(chapter) || chapter < 1) return null;
  return { book: match[1], chapter };
}

export function chapterLabel(ref: string | null | undefined): string {
  return ref || 'No chapter';
}

function snippet(text: string, max = 240): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).trimEnd()}…`;
}

export function buildCompiledSummary(
  entries: DbNote[],
  range: string,
  taskDate: string,
): string {
  const individual = entries.filter((n) => !n.is_compiled && n.filtered_text.trim());
  if (!individual.length) return '';

  const groups = new Map<string, DbNote[]>();
  for (const note of individual) {
    const key = note.book_chapter_ref || note.batch_range || 'Unknown';
    const list = groups.get(key) || [];
    list.push(note);
    groups.set(key, list);
  }

  const lines = [`${range} — compiled learn log`, `Date: ${taskDate}`, ''];
  let index = 0;
  for (const [ref, notes] of [...groups.entries()].sort((a, b) =>
    a[0].localeCompare(b[0]),
  )) {
    lines.push(ref);
    for (const note of notes) {
      index += 1;
      lines.push(`${index}. ${snippet(note.filtered_text)}`);
    }
    lines.push('');
  }
  lines.push(`Compiled from ${individual.length} learn${individual.length === 1 ? '' : 's'}.`);
  return lines.join('\n');
}

export async function ensureCompiledNote(
  db: { notes: any },
  opts: { batchId: string; range: string; taskDate: string },
): Promise<DbNote | null> {
  const { batchId, range, taskDate } = opts;
  const all = await db.notes.where('batch_id').equals(batchId).toArray();
  const compiled = all.find((n: DbNote) => n.is_compiled) || null;
  const individual = all.filter((n: DbNote) => !n.is_compiled && n.filtered_text.trim());
  if (!individual.length) return compiled;

  const summary = buildCompiledSummary(individual, range, taskDate);
  if (compiled) {
    if (compiled.filtered_text !== summary) {
      const updated = { ...compiled, filtered_text: summary, updated_at: new Date().toISOString() };
      await db.notes.put(updated);
      return updated;
    }
    return compiled;
  }

  const now = new Date().toISOString();
  const note: DbNote = {
    id: `compiled-${batchId}-${Date.now()}`,
    user_id: all[0]?.user_id || '',
    log_id: null,
    input_mode: 'compiled',
    raw_transcript: null,
    filtered_text: summary,
    book_chapter_ref: range,
    book: null,
    chapter: null,
    batch_id: batchId,
    task_date: taskDate,
    batch_range: range,
    is_compiled: true,
    created_at: now,
    updated_at: now,
    sync_state: 'queued',
  };
  await db.notes.add(note);
  return note;
}

export function batchIdFor(date: string, range: string): string {
  return `${date}-${range.replace(/[^a-z0-9]+/gi, '-').toLowerCase().replace(/^-|-$/g, '')}`;
}

export function groupLearnsByBatch(notes: DbNote[]): BatchGroup[] {
  const groups = new Map<string, BatchGroup>();

  for (const note of notes) {
    const batchId =
      note.batch_id ||
      `${note.task_date || 'unknown'}::${note.batch_range || 'batch'}`;
    const existing = groups.get(batchId);
    if (existing) {
      if (!note.is_compiled && note.filtered_text.trim()) {
        existing.entries.push(note);
      }
      if (note.is_compiled) existing.compiled = note;
      continue;
    }
    groups.set(batchId, {
      batchId,
      taskDate: note.task_date || '',
      range: note.batch_range || note.book_chapter_ref || 'Reading batch',
      entries: note.is_compiled ? [] : [note],
      compiled: note.is_compiled ? note : null,
    });
  }

  return [...groups.values()]
    .map((group) => ({
      ...group,
      entries: group.entries.sort(
        (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime(),
      ),
      compiled: group.compiled
        ? { ...group.compiled, updated_at: group.compiled.updated_at }
        : null,
    }))
    .sort((a, b) => b.taskDate.localeCompare(a.taskDate));
}

export async function copyText(text: string): Promise<boolean> {
  const value = text.trim();
  if (!value) return false;
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    try {
      const el = document.createElement('textarea');
      el.value = value;
      el.setAttribute('readonly', '');
      el.style.position = 'fixed';
      el.style.opacity = '0';
      document.body.appendChild(el);
      el.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(el);
      return ok;
    } catch {
      return false;
    }
  }
}