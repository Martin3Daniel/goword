'use client';

interface ChapterRowProps {
  step: number;
  logId: string;
  bookChapterRef: string;
  isCatchUp: boolean;
  status: 'pending' | 'completed';
  onToggle: (logId: string, checked: boolean) => void;
  onOpen: (ref: string) => void;
}

export default function ChapterRow({
  step,
  logId,
  bookChapterRef,
  isCatchUp,
  status,
  onToggle,
  onOpen,
}: ChapterRowProps) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '10px 12px',
        borderRadius: 10,
        border: `1px solid var(--border, #ddd)`,
        marginBottom: 6,
        background: status === 'completed' ? 'var(--muted, #f3e8dc)' : 'var(--card, #fff)',
        cursor: 'pointer',
      }}
      onClick={() => onOpen(bookChapterRef)}
    >
      <span
        style={{
          fontFamily: 'var(--font-serif, Literata)',
          fontWeight: 600,
          color: 'var(--ink, #2b241c)',
          minWidth: 20,
          textAlign: 'center',
        }}
      >
        {step}
      </span>
      <span
        style={{
          flex: 1,
          fontSize: 14,
          color: 'var(--ink-soft, #5a4a3c)',
          textDecoration: status === 'completed' ? 'line-through' : 'none',
        }}
      >
        {bookChapterRef}
      </span>
      {isCatchUp && (
        <span
          style={{
            fontSize: 11,
            padding: '2px 6px',
            borderRadius: 4,
            background: 'var(--accent, #8b4513)',
            color: '#fff',
            fontWeight: 600,
          }}
        >
          2×
        </span>
      )}
      <input
        type="checkbox"
        checked={status === 'completed'}
        onChange={(e) => onToggle(logId, e.target.checked)}
        style={{
          width: 20,
          height: 20,
          accentColor: 'var(--accent, #8b4513)',
          marginLeft: 8,
        }}
      />
    </div>
  );
}
