'use client';

import { ChevronDown, Copy, Edit3, Trash2, FileText } from 'lucide-react';
import type { DbNote } from '@/db/local';

interface LearnCardProps {
  note: DbNote;
  expanded: boolean;
  onToggleExpand: () => void;
  onCopy: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export default function LearnCard({
  note,
  expanded,
  onToggleExpand,
  onCopy,
  onEdit,
  onDelete,
}: LearnCardProps) {
  const compiled = note.is_compiled;
  const text = note.filtered_text || '';
  const long = text.length > 280;
  const showText = compiled || expanded || !long;
  const raw = note.raw_transcript;

  return (
    <article className={`learn-card${compiled ? ' learn-card--compiled' : ''}`}>
      <div className="learn-card__head">
        <h3>{compiled ? 'Compiled batch log' : note.book_chapter_ref || note.batch_range || 'Learn'}</h3>
        <span className="learn-card__time">{formatTime(note.updated_at)}</span>
      </div>

      {compiled ? (
        <div className="chip-row" style={{ marginBottom: 10 }}>
          <span className="chip chip--gold">Auto-compiled</span>
          {note.batch_range ? <span className="chip">{note.batch_range}</span> : null}
        </div>
      ) : (
        <div className="chip-row" style={{ marginBottom: 10 }}>
          <span className="chip">
            <FileText aria-hidden="true" size={13} />
            {note.book_chapter_ref || 'Batch note'}
          </span>
          {note.task_date ? <span className="chip">{note.task_date}</span> : null}
          {note.input_mode === 'voice' ? <span className="chip chip--gold">Voice</span> : null}
        </div>
      )}

      <div className="learn-card__text">{showText ? text : `${text.slice(0, 280)}…`}</div>

      {raw && expanded ? (
        <details className="stack--sm" style={{ marginTop: 10 }}>
          <summary className="small muted" style={{ cursor: 'pointer', fontWeight: 700 }}>
            Raw transcript
          </summary>
          <div className="small" style={{ whiteSpace: 'pre-wrap', color: 'var(--muted)' }}>
            {raw}
          </div>
        </details>
      ) : null}

      <div className="learn-card__actions">
        {compiled ? (
          <button className="btn btn--primary btn--sm" onClick={onCopy}>
            <Copy size={16} /> Copy Full Batch Log
          </button>
        ) : (
          <>
            {long && expanded ? (
              <button className="btn btn--secondary btn--sm" onClick={onToggleExpand}>
                <ChevronDown size={16} /> Show less
              </button>
            ) : null}
            <button className="btn btn--secondary btn--sm" onClick={onCopy}>
              <Copy size={16} /> Copy Learn
            </button>
            <button className="btn btn--secondary btn--sm" onClick={onEdit}>
              <Edit3 size={16} /> Edit
            </button>
            <button className="btn btn--danger btn--sm" onClick={onDelete}>
              <Trash2 size={16} /> Delete
            </button>
          </>
        )}
      </div>
    </article>
  );
}