'use client';

import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';

export default function ReadPage() {
  const params = useParams();
  const ref = (params?.ref as string) || 'John 1';
  const [verse, setVerse] = useState<string>('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Placeholder: verse text comes from public/bible/<book>.json in Phase 4+
    // For Phase 3, render the ref shell so the habit flow is complete.
    setLoading(false);
  }, [ref]);

  return (
    <div style={{ padding: 16, maxWidth: 680, margin: '0 auto', minHeight: '100vh' }}>
      <h1 style={{ fontFamily: 'var(--font-serif, Literata)', fontSize: 26, color: 'var(--accent, #8b4513)', marginBottom: 12 }}>
        {ref}
      </h1>
      {loading ? (
        <p>Loading…</p>
      ) : (
        <div style={{ fontFamily: 'var(--font-serif, Literata)', fontSize: 17, lineHeight: 1.7, color: 'var(--ink, #2b241c)', whiteSpace: 'pre-wrap' }}>
          {verse || '(Verse text loads here — Bible chapter data ships in the next phase.)'}
        </div>
      )}
      <p style={{ marginTop: 16, fontSize: 12, color: 'var(--muted-foreground, #666)' }}>
        Tap a chapter to mark it complete.
      </p>
    </div>
  );
}
