'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { localDateKey } from '@/services/streak';
import { bookKeyFor, refForBookKey } from '@/services/books';
import { filterTranscript } from '@/services/voiceFilter';
import TopBar from '@/components/top-bar';
import BottomNav from '@/components/bottom-nav';

type ViewMode = 'clean' | 'raw' | 'compare';

interface LensNote {
  id: string;
  user_id: string;
  book_chapter_ref: string | null;
  batch_id: string | null;
  input_mode: string;
  raw_transcript: string | null;
  filtered_text: string;
  batch_range?: string | null;
  created_at: string;
  updated_at: string;
}

export default function LensPage() {
  const router = useRouter();
  const { user, db } = useAuth();
  const [today, setToday] = useState<string>('');
  const [batchRefs, setBatchRefs] = useState<string[]>([]);
  const [batchRange, setBatchRange] = useState<string>('Whole batch');
  const [selectedRef, setSelectedRef] = useState<string>('batch');
  const [mode, setMode] = useState<'type' | 'voice'>('type');
  const [text, setText] = useState('');
  const [view, setView] = useState<ViewMode>('clean');
  const [notes, setNotes] = useState<LensNote[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const recognitionRef = useRef<any>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [rawTranscript, setRawTranscript] = useState('');

  const loadBatch = useCallback(async () => {
    if (!user || !db) return;
    const tz = user.timezone || 'UTC';
    const todayKey = localDateKey(new Date(), tz);
    setToday(todayKey);

    const dayLogs = await db.reading_logs
      .where('user_id')
      .equals(user.id)
      .and((l) => l.target_date === todayKey)
      .toArray();

    const refs = dayLogs.map((l) => l.book_chapter_ref);
    setBatchRefs(refs);
    const range =
      refs.length === 0
        ? 'Whole batch'
        : refs.length === 1
          ? refs[0]
          : `${refs[0]} \u2013 ${refs[refs.length - 1]}`;
    setBatchRange(range);
    setSelectedRef(refs[0] || 'batch');

    const allNotes = await db.notes
      .where('user_id')
      .equals(user.id)
      .toArray();
    setNotes(
      allNotes
        .filter((n) => n.task_date === todayKey || n.batch_id)
        .sort(
          (a, b) =>
            new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime(),
        ),
    );
    setLoading(false);
  }, [user, db]);

  useEffect(() => {
    loadBatch();
  }, [loadBatch]);

  const saveLearn = useCallback(
    async (filtered: string, raw: string | null, inputMode: string) => {
      if (!user || !db || !filtered.trim()) return;
      const ref =
        selectedRef === 'batch' ? batchRefs[0] || '' : selectedRef;
      const bookKey = ref ? bookKeyFor(ref.split(' ')[0]) : null;
      const chapterMatch = ref.match(/\d+$/);
      const chapter = chapterMatch ? parseInt(chapterMatch[0], 10) : null;
      const now = new Date().toISOString();
      const batchId = `${today}-${batchRange.replace(/\s/g, '')}`;
      await db.notes.add({
        id: `note-${user.id}-${now}-${Math.random().toString(36).slice(2)}`,
        user_id: user.id,
        log_id: null,
        input_mode: inputMode as any,
        raw_transcript: raw,
        filtered_text: filtered.trim(),
        book_chapter_ref: ref || null,
        batch_id: batchId,
        task_date: today,
        batch_range: batchRange,
        is_compiled: false,
        created_at: now,
        updated_at: now,
        sync_state: 'queued',
      });
      setText('');
      setRawTranscript('');
      await loadBatch();
    },
    [user, db, selectedRef, batchRefs, batchRange, today, loadBatch],
  );

  const handleSave = useCallback(() => {
    saveLearn(text, null, 'typed');
  }, [text, saveLearn]);

  const handleVoiceSave = useCallback(() => {
    saveLearn(filterTranscript(rawTranscript).filtered, rawTranscript, 'voice');
  }, [rawTranscript, saveLearn]);

  const handleDelete = useCallback(async (id: string) => {
    if (!user || !db) return;
    if (!confirm('Delete this Learn?')) return;
    await db.notes.delete(id);
    await loadBatch();
  }, [user, db, loadBatch]);

  const handleCopy = useCallback(async (txt: string) => {
    try {
      await navigator.clipboard.writeText(txt);
    } catch {}
  }, []);

  const speechSupported =
    typeof window !== 'undefined' &&
    !!( (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition );

  const startRecording = useCallback(() => {
    const SR =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return;
    recognitionRef.current = new SR();
    recognitionRef.current.continuous = true;
    recognitionRef.current.interimResults = true;
    recognitionRef.current.lang = 'en-US';
    recognitionRef.current.onresult = (e: any) => {
      let transcript = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        transcript += e.results[i][0].transcript;
      }
      setRawTranscript(transcript);
    };
    recognitionRef.current.onend = () => {
      setIsRecording(false);
    };
    recognitionRef.current.onerror = () => {
      setIsRecording(false);
    };
    recognitionRef.current.start();
    setIsRecording(true);
  }, []);

  const stopRecording = useCallback(() => {
    recognitionRef.current?.stop();
    setIsRecording(false);
  }, []);

  const filtered = filterTranscript(text || rawTranscript || '').filtered;

  if (loading || !user || !db) return null;

  const userNotes = notes.filter((n) => n.user_id === user.id);

  return (
    <div style={{ maxWidth: 680, margin: '0 auto', paddingBottom: 90, minHeight: '100vh' }}>
      <TopBar title="Learns Log" />
      <div style={{ padding: '0 16px' }}>
        {/* Composer */}
        <div
          style={{
            padding: 16,
            borderRadius: 12,
            border: `1px solid var(--border, #ddd)`,
            background: 'var(--card, #fff)',
            marginBottom: 16,
          }}
        >
          <div style={{ fontSize: 11, color: 'var(--muted-foreground, #666)', textTransform: 'uppercase', letterSpacing: '0.5px', fontWeight: 600, marginBottom: 8 }}>
            Write / Dictate Learn
          </div>
          <div style={{ marginBottom: 8 }}>
            <label style={{ fontSize: 12, color: 'var(--ink-soft, #5a4a3c)', fontWeight: 600 }}>
              Linked chapter / batch
            </label>
            <select
              value={selectedRef}
              onChange={(e) => setSelectedRef(e.target.value as any)}
              style={{
                padding: '8px 10px',
                fontSize: 13,
                borderRadius: 8,
                border: `1px solid var(--border, #ddd)`,
                width: '100%',
                marginTop: 4,
              }}
            >
              <option value="batch">{batchRange} (whole batch)</option>
              {batchRefs.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
          <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
            <button
              onClick={() => setMode('type')}
              style={{
                flex: 1,
                minHeight: 36,
                background: mode === 'type' ? 'var(--accent, #8b4513)' : 'var(--surface, #f5efe6)',
                color: mode === 'type' ? '#fff' : 'var(--ink-soft, #5a4a3c)',
                border: 'none',
                borderRadius: 8,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Type Reflection
            </button>
            <button
              onClick={() => setMode('voice')}
              disabled={!speechSupported}
              style={{
                flex: 1,
                minHeight: 36,
                background: mode === 'voice' ? 'var(--accent, #8b4513)' : 'var(--surface, #f5efe6)',
                color: mode === 'voice' ? '#fff' : 'var(--ink-soft, #5a4a3c)',
                border: 'none',
                borderRadius: 8,
                fontWeight: 600,
                cursor: !speechSupported ? 'not-allowed' : 'pointer',
                opacity: !speechSupported ? 0.5 : 1,
              }}
            >
              Voice Note
            </button>
          </div>
          {mode === 'type' ? (
            <>
              <textarea
                id="learn-text"
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={5}
                placeholder="Write your reflection..."
                style={{
                  width: '100%',
                  fontSize: 14,
                  padding: 10,
                  borderRadius: 10,
                  border: `1px solid var(--border, #ddd)`,
                  fontFamily: 'inherit',
                  marginBottom: 10,
                  resize: 'vertical',
                }}
              />
              <button onClick={handleSave} style={{ width: '100%', minHeight: 44, background: 'var(--accent, #8b4513)', color: '#fff', border: 'none', borderRadius: 10, fontWeight: 600, cursor: 'pointer' }}>
                Save Learn
              </button>
              <p style={{ marginTop: 8, fontSize: 12, color: 'var(--muted-foreground, #666)' }}>
                Saved verbatim. No AI rewriting.
              </p>
            </>
          ) : (
            <>
              <div
                style={{
                  padding: 12,
                  borderRadius: 10,
                  border: `1px solid var(--border, #ddd)`,
                  background: isRecording ? 'var(--warning-bg, #fff4e6)' : 'var(--muted, #f3e8dc)',
                  marginBottom: 10,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                  <div
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: '50%',
                      background: isRecording ? 'var(--destructive, #dc2626)' : 'var(--muted-foreground, #666)',
                      animation: isRecording ? 'pulse 1.5s infinite' : 'none',
                    }}
                  />
                  <span style={{ fontWeight: 600, color: 'var(--ink, #2b241c)' }}>
                    {isRecording ? 'Recording — tap Stop when finished' : 'Tap to start recording'}
                  </span>
                </div>
                <button
                  onClick={isRecording ? stopRecording : startRecording}
                  style={{
                    minHeight: 40,
                    borderRadius: 10,
                    border: 'none',
                    background: isRecording ? 'var(--destructive, #dc2626)' : 'var(--surface, #f5efe6)',
                    color: isRecording ? '#fff' : 'var(--ink-soft, #5a4a3c)',
                    fontWeight: 600,
                    cursor: 'pointer',
                    padding: '0 16px',
                  }}
                >
                  {isRecording ? 'Stop' : 'Record'}
                </button>
              </div>
              {rawTranscript && (
                <div style={{ marginBottom: 8, fontSize: 12, color: 'var(--muted-foreground, #666)' }}>
                  Raw: {rawTranscript.slice(0, 200)}{rawTranscript.length > 200 ? '…' : ''}
                </div>
              )}
              <button onClick={handleVoiceSave} disabled={!rawTranscript} style={{ width: '100%', minHeight: 44, background: rawTranscript ? 'var(--accent, #8b4513)' : 'var(--muted, #f3e8dc)', color: rawTranscript ? '#fff' : 'var(--muted-foreground, #666)', border: 'none', borderRadius: 10, fontWeight: 600, cursor: rawTranscript ? 'pointer' : 'not-allowed' }}>
                Save Learn
              </button>
              <p style={{ marginTop: 8, fontSize: 12, color: 'var(--muted-foreground, #666)' }}>
                Voice notes pass through a deterministic, non-AI filter.
              </p>
            </>
          )}
        </div>

        {/* Saved learns */}
        <div style={{ fontSize: 11, color: 'var(--muted-foreground, #666)', textTransform: 'uppercase', letterSpacing: '0.5px', fontWeight: 600, marginBottom: 8 }}>
          Saved Learns Log
        </div>
        {!userNotes.length ? (
          <div style={{ padding: 24, color: 'var(--muted-foreground, #666)', textAlign: 'center' }}>
            No saved Learns yet. Write or dictate a reflection above.
          </div>
        ) : (
          <>
            {userNotes.map((n) => (
              <div
                key={n.id}
                style={{
                  padding: 14,
                  borderRadius: 12,
                  border: `1px solid var(--border, #ddd)`,
                  background: 'var(--card, #fff)',
                  marginBottom: 10,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6 }}>
                  <span
                    style={{
                      fontSize: 12,
                      fontWeight: 700,
                      color: 'var(--accent, #8b4513)',
                      fontFamily: 'var(--font-serif, Literata)',
                    }}
                  >
                    {n.book_chapter_ref || n.batch_range || 'Unknown batch'}
                  </span>
                  <span
                    style={{
                      fontSize: 11,
                      color: 'var(--muted-foreground, #666)',
                    }}
                  >
                    {new Date(n.updated_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
                <div style={{ marginBottom: 8 }}>
                  {view === 'clean' ? (
                    <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.6, color: 'var(--ink, #2b241c)' }}>
                      {n.filtered_text}
                    </div>
                  ) : view === 'raw' ? (
                    <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.6, color: 'var(--muted-foreground, #666)', fontSize: 13 }}>
                      {n.raw_transcript || '(no raw transcript)'}
                    </div>
                  ) : (
                    <div style={{ display: 'flex', gap: 10 }}>
                      <div style={{ flex: 1, borderRight: `1px solid var(--border, #ddd)`, paddingRight: 8 }}>
                        <div style={{ fontSize: 11, color: 'var(--muted-foreground, #666)', marginBottom: 4 }}>Raw</div>
                        <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.6, color: 'var(--muted-foreground, #666)', fontSize: 13 }}>
                          {n.raw_transcript || '(no raw transcript)'}
                        </div>
                      </div>
                      <div style={{ flex: 1, paddingLeft: 8 }}>
                        <div style={{ fontSize: 11, color: 'var(--muted-foreground, #666)', marginBottom: 4 }}>Clean</div>
                        <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.6, color: 'var(--ink, #2b241c)' }}>
                          {n.filtered_text}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                  {[ 'clean', 'raw', 'compare' ].map((v) => (
                    <button
                      key={v}
                      onClick={() => setView(v as ViewMode)}
                      style={{
                        flex: 1,
                        minHeight: 30,
                        border: `1px solid var(--border, #ddd)`,
                        background: view === v ? 'var(--accent, #8b4513)' : 'var(--surface, #f5efe6)',
                        color: view === v ? '#fff' : 'var(--ink-soft, #5a4a3c)',
                        borderRadius: 6,
                        fontSize: 11,
                        fontWeight: 600,
                        cursor: 'pointer',
                        textTransform: 'uppercase',
                        letterSpacing: '0.3px',
                      }}
                    >
                      {v}
                    </button>
                  ))}
                  <button
                    onClick={() => handleCopy(n.filtered_text || n.raw_transcript || '')}
                    style={{
                      flex: 1,
                      minHeight: 30,
                      border: `1px solid var(--border, #ddd)`,
                      background: 'var(--surface, #f5efe6)',
                      color: 'var(--ink-soft, #5a4a3c)',
                      borderRadius: 6,
                      fontSize: 11,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Copy Learn
                  </button>
                  <button
                    onClick={() => handleDelete(n.id)}
                    style={{
                      flex: 1,
                      minHeight: 30,
                      border: `1px solid var(--border, #ddd)`,
                      background: 'var(--surface, #f5efe6)',
                      color: 'var(--destructive, #dc2626)',
                      borderRadius: 6,
                      fontSize: 11,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </>
        )}
      </div>
      <BottomNav active="Learns" />
    </div>
  );
}
