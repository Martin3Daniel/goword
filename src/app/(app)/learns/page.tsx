'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Mic,
  MicOff,
  Copy,
  Edit3,
  Trash2,
  Sparkles,
  BookOpen,
  Check,
  RotateCcw,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { deleteNote, recordNote, updateNote } from '@/db/repositories';
import { localDateKey } from '@/services/streak';
import { filterTranscript } from '@/services/voiceFilter';
import { refToParts, ensureCompiledNote, groupLearnsByBatch, batchIdFor, copyText, type BatchGroup } from '@/services/learns';
import type { DbNote } from '@/db/local';
import TopBar from '@/components/top-bar';
import BottomNav from '@/components/bottom-nav';
import LearnCard from '@/components/learn-card';

type Mode = 'type' | 'voice';

function deriveRange(items: DbNote[]): string {
  const refs = items
    .map((n) => n.book_chapter_ref)
    .filter((r): r is string => Boolean(r));
  if (refs.length === 0) return items[0]?.batch_range || 'Reading batch';
  if (refs.length === 1) return refs[0];
  return `${refs[0]} \u2013 ${refs[refs.length - 1]}`;
}

export default function LearnsPage() {
  const searchParams = useSearchParams();
  const refParam = searchParams.get('ref');
  const batchParam = searchParams.get('batch');
  const { user, db, syncNow } = useAuth();

  const [today, setToday] = useState('');
  const [todayLogs, setTodayLogs] = useState<any[]>([]);
  const [batchRange, setBatchRange] = useState('');
  const [selected, setSelected] = useState('batch');
  const [mode, setMode] = useState<Mode>('type');
  const [text, setText] = useState('');
  const [rawTranscript, setRawTranscript] = useState('');
  const [notes, setNotes] = useState<DbNote[]>([]);
  const [groups, setGroups] = useState<BatchGroup[]>([]);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [recording, setRecording] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const recognitionRef = useRef<any>(null);

  const load = useCallback(async () => {
    if (!user || !db) return;
    setLoading(true);
    const tz = user.timezone || 'UTC';
    const todayKey = localDateKey(new Date(), tz);
    setToday(todayKey);

    const logs = await db.reading_logs.where('user_id').equals(user.id).toArray();
    const todayLogRows = logs.filter((l) => l.target_date === todayKey);
    setTodayLogs(todayLogRows);
    const range =
      todayLogRows.length === 0
        ? ''
        : todayLogRows.length === 1
          ? todayLogRows[0].book_chapter_ref
          : `${todayLogRows[0].book_chapter_ref} \u2013 ${todayLogRows[todayLogRows.length - 1].book_chapter_ref}`;
    setBatchRange(range);

    const allNotes = await db.notes.where('user_id').equals(user.id).toArray();
    setNotes(allNotes);

    // Compile (or refresh) every batch that has individual Learns.
    const byBatch = new Map<string, DbNote[]>();
    for (const n of allNotes) {
      const key = n.batch_id || `${n.task_date}::${n.batch_range || 'batch'}`;
      const list = byBatch.get(key) || [];
      list.push(n);
      byBatch.set(key, list);
    }
    for (const [batchId, items] of byBatch) {
      const individual = items.filter((n) => !n.is_compiled && n.filtered_text.trim());
      if (!individual.length) continue;
      await ensureCompiledNote(db, {
        batchId,
        range: items[0]?.batch_range || deriveRange(items),
        taskDate: items[0]?.task_date || todayKey,
      });
    }

    const refreshed = await db.notes.where('user_id').equals(user.id).toArray();
    setNotes(refreshed);
    setGroups(groupLearnsByBatch(refreshed));
    setLoading(false);
  }, [user, db]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!refParam) return;
    const options = ['batch', ...todayLogs.map((l) => l.book_chapter_ref)];
    if (refParam !== 'batch' && !options.includes(refParam)) options.push(refParam);
    if (options.includes(refParam)) setSelected(refParam);
    else if (options.length > 1 && !options.includes('batch')) setSelected('batch');
  }, [refParam, todayLogs]);

  const targetLabel = selected === 'batch' ? `Whole batch · ${batchRange || 'today'}` : selected;

  const save = useCallback(
    async (raw: string | null, cleaned: string, inputMode: 'typed' | 'voice') => {
      if (!user || !db || !cleaned.trim()) return;
      setSaving(true);
      setNotice(null);
      const now = new Date().toISOString();
      const inToday = selected !== 'batch' && todayLogs.some((l) => l.book_chapter_ref === selected);
      const isBatch = selected === 'batch';

      let batchId: string;
      let range: string;
      let book: string | null = null;
      let chapter: number | null = null;

      if (isBatch) {
        batchId = batchIdFor(today, batchRange);
        range = batchRange || 'Today';
      } else {
        const parts = refToParts(selected);
        book = parts?.book ?? null;
        chapter = parts?.chapter ?? null;
        if (inToday) {
          batchId = batchIdFor(today, batchRange);
          range = batchRange || selected;
        } else {
          batchId = `${today}::${selected}`;
          range = selected;
        }
      }

      const note: DbNote = {
        id: `note-${user.id}-${now}-${Math.random().toString(36).slice(2)}`,
        user_id: user.id,
        log_id: null,
        input_mode: inputMode,
        raw_transcript: raw,
        filtered_text: cleaned.trim(),
        book_chapter_ref: isBatch ? null : selected,
        book,
        chapter,
        batch_id: batchId,
        task_date: today,
        batch_range: range,
        is_compiled: false,
        created_at: now,
        updated_at: now,
        sync_state: 'queued',
      };

      await recordNote(db, note);
      setText('');
      setRawTranscript('');
      await load();
      void syncNow();
      setSaving(false);
      setNotice('Learn saved and linked to its chapter or batch.');
    },
    [user, db, selected, todayLogs, batchRange, today, load],
  );

  const handleSave = useCallback(() => {
    const cleaned = filterTranscript(text).filtered;
    void save(null, cleaned, 'typed');
  }, [save, text]);

  const handleVoiceSave = useCallback(() => {
    const cleaned = filterTranscript(rawTranscript).filtered;
    void save(rawTranscript, cleaned, 'voice');
  }, [save, rawTranscript]);

  const handleDelete = useCallback(
    async (note: DbNote) => {
      if (!user || !db) return;
      if (note.is_compiled) return;
      if (!window.confirm('Delete this Learn?')) return;
      await deleteNote(db, note.id);
      await load();
      void syncNow();
    },
    [user, db, load],
  );

  const handleEditSave = useCallback(async () => {
    if (!user || !db || !editingId) return;
    const updated = await updateNote(db, editingId, {
      filtered_text: editText.trim(),
    });
    if (updated) {
      await load();
      void syncNow();
      setEditingId(null);
      setEditText('');
    }
  }, [db, editingId, editText, load]);

  const toggleExpand = useCallback((id: string) => {
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));
  }, []);

  const startEdit = useCallback((note: DbNote) => {
    if (note.is_compiled) return;
    setEditingId(note.id);
    setEditText(note.filtered_text);
  }, []);

  const handleCopy = useCallback(async (text: string) => {
    const ok = await copyText(text);
    setNotice(ok ? 'Copied to clipboard.' : 'Could not copy. Select and copy manually.');
  }, []);

  const speechSupported =
    typeof window !== 'undefined' &&
    !!(
      (window as any).SpeechRecognition ||
      (window as any).webkitSpeechRecognition
    );

  const startRecording = useCallback(() => {
    const SR =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return;
    recognitionRef.current = new SR();
    recognitionRef.current.continuous = true;
    recognitionRef.current.interimResults = true;
    recognitionRef.current.lang = 'en-US';
    recognitionRef.current.onresult = (event: any) => {
      let transcript = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        transcript += event.results[i][0].transcript;
      }
      setRawTranscript(transcript);
    };
    recognitionRef.current.onend = () => setRecording(false);
    recognitionRef.current.onerror = () => setRecording(false);
    recognitionRef.current.start();
    setRecording(true);
  }, []);

  const stopRecording = useCallback(() => {
    recognitionRef.current?.stop();
    setRecording(false);
  }, []);

  const visibleGroups = batchParam
    ? groups.filter((g) => g.batchId === batchParam)
    : groups;

  if (loading || !user || !db) {
    return (
      <div className="app-shell">
        <TopBar title="Learns Log" />
        <div className="empty">
          <div className="empty__icon"><Sparkles aria-hidden="true" /></div>
          <h3>Waking your journal…</h3>
          <p className="small">Loading your saved Learns and compiled batch summaries.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <TopBar
        title="Learns Log"
        subtitle="What you learned, tied to the chapter or batch it came from."
        action={
          <Link href="/today" className="btn btn--secondary btn--sm">
            <BookOpen aria-hidden="true" /> Read
          </Link>
        }
      />

      {notice ? (
        <div className="notice" style={{ marginBottom: 14 }} role="status">
          <Check aria-hidden="true" size={18} />
          <span>{notice}</span>
          <button
            className="btn btn--ghost btn--sm"
            style={{ marginLeft: 'auto', minHeight: 34 }}
            onClick={() => setNotice(null)}
            aria-label="Dismiss message"
          >
            <RotateCcw size={16} />
          </button>
        </div>
      ) : null}

      <section className="card card__body" style={{ marginBottom: 20 }}>
        <div className="card__head">
          <div>
            <h2 className="card__title">Write / Dictate a Learn</h2>
            <p className="card__meta">
              It auto-tags the chapter you are reading, or the batch you selected.
            </p>
          </div>
          <span className="badge badge--gold">Chapter-linked</span>
        </div>

        <div className="field">
          <label className="field__label" htmlFor="learn-link">
            Linked chapter / batch
          </label>
          <select
            id="learn-link"
            className="select"
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
          >
            <option value="batch">{targetLabel}</option>
            {todayLogs.map((l) => (
              <option key={l.id} value={l.book_chapter_ref}>
                {l.book_chapter_ref}
                {l.status === 'completed' ? ' · completed' : ''}
              </option>
            ))}
            {refParam && !todayLogs.some((l) => l.book_chapter_ref === refParam) ? (
              <option value={refParam}>{refParam} · from reader</option>
            ) : null}
          </select>
        </div>

        <div className="segmented" style={{ marginBottom: 12 }} role="group" aria-label="Learn input mode">
          <button
            className="segmented__btn"
            aria-pressed={mode === 'type'}
            onClick={() => setMode('type')}
          >
            <Edit3 size={16} aria-hidden="true" /> Type
          </button>
          <button
            className="segmented__btn"
            aria-pressed={mode === 'voice'}
            onClick={() => setMode('voice')}
            disabled={!speechSupported}
          >
            {recording ? <MicOff size={16} aria-hidden="true" /> : <Mic size={16} aria-hidden="true" />}
            {recording ? 'Recording…' : 'Voice'}
          </button>
        </div>

        {mode === 'type' ? (
          <>
            <label className="visually-hidden" htmlFor="learn-text">
              Learn text
            </label>
            <textarea
              id="learn-text"
              className="textarea"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="What did this chapter or batch teach you?"
              rows={5}
            />
            <button
              className="btn btn--primary btn--block"
              style={{ marginTop: 10 }}
              onClick={handleSave}
              disabled={saving || !text.trim()}
            >
              <Sparkles aria-hidden="true" /> {saving ? 'Saving…' : 'Save Learn'}
            </button>
            <p className="small muted" style={{ marginTop: 8 }}>
              Saved verbatim. No AI rewriting.
            </p>
          </>
        ) : (
          <>
            <div className={`notice${recording ? ' is-recording' : ''}`} style={{ marginBottom: 12 }}>
              <Mic aria-hidden="true" size={18} />
              <span>
                {recording
                  ? 'Recording — tap Stop when finished.'
                  : 'Tap record, speak your reflection, then save.'}
              </span>
              <button
                className="btn btn--secondary btn--sm"
                style={{ marginLeft: 'auto', minHeight: 38 }}
                onClick={recording ? stopRecording : startRecording}
                disabled={!speechSupported}
              >
                {recording ? 'Stop' : 'Record'}
              </button>
            </div>
            {rawTranscript ? (
              <>
                <label className="field__label" htmlFor="learn-voice">
                  Transcript
                </label>
                <textarea
                  id="learn-voice"
                  className="textarea"
                  value={rawTranscript}
                  onChange={(e) => setRawTranscript(e.target.value)}
                  rows={4}
                />
                <button
                  className="btn btn--primary btn--block"
                  style={{ marginTop: 10 }}
                  onClick={handleVoiceSave}
                  disabled={saving || !rawTranscript.trim()}
                >
                  {saving ? 'Saving…' : 'Save Learn'}
                </button>
              </>
            ) : (
              <p className="small muted">
                Voice notes pass through a deterministic, non-AI filter.
              </p>
            )}
          </>
        )}
      </section>

      <div className="row row--between" style={{ margin: '4px 0 12px' }}>
        <div>
          <h2 style={{ fontSize: 17, fontWeight: 800 }}>Saved Learns Log</h2>
          <p className="small muted">Grouped by daily reading batch, compiled summaries on top.</p>
        </div>
        <span className="badge">{visibleGroups.length} {visibleGroups.length === 1 ? 'batch' : 'batches'}</span>
      </div>

      {visibleGroups.length === 0 ? (
        batchParam ? (
          <div className="empty">
            <div className="empty__icon"><BookOpen aria-hidden="true" /></div>
            <h3>Batch not found</h3>
            <p className="small">That batch has no saved Learns yet.</p>
            <Link href="/learns" className="btn btn--primary" style={{ marginTop: 14 }}>
              View all batches
            </Link>
          </div>
        ) : (
          <div className="empty">
            <div className="empty__icon"><BookOpen aria-hidden="true" /></div>
            <h3>No Learns yet</h3>
            <p className="small">
              Write or dictate a reflection above, or open a chapter and choose “Write a Learn”.
            </p>
            <Link href="/today" className="btn btn--primary" style={{ marginTop: 14 }}>
              Open Today’s Reading
            </Link>
          </div>
        )
      ) : (
        <div className="stack">
          {visibleGroups.map((group) => {
            const compiled = group.compiled;
            return (
              <section key={group.batchId} className="card card__body" style={{ padding: 18 }}>
                <div className="row row--between" style={{ marginBottom: 12 }}>
                  <div>
                    <h2 style={{ fontSize: 16.5, fontWeight: 800 }}>{group.range}</h2>
                    <p className="small muted">{group.taskDate}</p>
                  </div>
                  <span className="badge badge--gold">
                    {group.entries.length + (compiled ? 1 : 0)} {group.entries.length + (compiled ? 1 : 0) === 1 ? 'entry' : 'entries'}
                  </span>
                </div>

                {compiled ? (
                  <div style={{ marginBottom: 14 }}>
                    <LearnCard
                      note={compiled}
                      expanded
                      onToggleExpand={() => {}}
                      onCopy={() => handleCopy(compiled.filtered_text)}
                      onEdit={() => {}}
                      onDelete={() => {}}
                    />
                  </div>
                ) : null}

                {group.entries.length === 0 && !compiled ? (
                  <p className="small muted">No individual Learns yet.</p>
                ) : (
                  <div className="learn-list">
                    {group.entries.map((note) =>
                      editingId === note.id ? (
                        <div key={note.id} className="learn-card">
                          <label className="field__label" htmlFor={`edit-${note.id}`}>
                            Edit Learn
                          </label>
                          <textarea
                            id={`edit-${note.id}`}
                            className="textarea"
                            value={editText}
                            onChange={(e) => setEditText(e.target.value)}
                            rows={5}
                          />
                          <div className="learn-card__actions">
                            <button
                              className="btn btn--primary btn--sm"
                              onClick={handleEditSave}
                              disabled={!editText.trim()}
                            >
                              Save changes
                            </button>
                            <button
                              className="btn btn--secondary btn--sm"
                              onClick={() => {
                                setEditingId(null);
                                setEditText('');
                              }}
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <LearnCard
                          key={note.id}
                          note={note}
                          expanded={Boolean(expanded[note.id])}
                          onToggleExpand={() => toggleExpand(note.id)}
                          onCopy={() => handleCopy(note.filtered_text)}
                          onEdit={() => startEdit(note)}
                          onDelete={() => handleDelete(note)}
                        />
                      ),
                    )}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      <BottomNav />
    </div>
  );
}