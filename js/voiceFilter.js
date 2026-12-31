// voiceFilter.js — Deterministic, non-AI voice-note filter (strictly pipeline-based).
// NEVER calls generative AI. Pipeline:
//   Step 1: raw_transcript (already produced by OS speech-to-text)
//   Step 2: tokenize into ordered words + punctuation map
//   Step 3: strip configurable filler dictionary
//   Step 4: collapse immediate consecutive duplicate tokens
//   Step 5: rejoin, preserving original word order, vocabulary, and casing
//
// The filter never reorders clauses, substitutes synonyms, alters grammar,
// or inserts words.

export const DEFAULT_FILLERS = ['um', 'uh', 'er', 'ah', 'like', 'you know'];

// ---------- Tokenization ----------
const WORD_RE = /[A-Za-z0-9]+(?:['’][A-Za-z0-9]+)*/g;

export function tokenize(raw) {
  const tokens = [];
  let i = 0;
  const text = raw || '';
  while (i < text.length) {
    const ch = text[i];
    if (/\s/.test(ch)) {
      let j = i;
      while (j < text.length && /\s/.test(text[j])) j++;
      tokens.push({ text: text.slice(i, j), kind: 'space' });
      i = j;
    } else if (/[A-Za-z0-9]/.test(ch)) {
      WORD_RE.lastIndex = i;
      const m = WORD_RE.exec(text);
      const word = m ? m[0] : ch;
      tokens.push({ text: word, kind: 'word' });
      i += word.length;
    } else {
      tokens.push({ text: ch, kind: 'punct' });
      i += 1;
    }
  }
  return tokens;
}

function isWordToken(t) { return !!t && t.kind === 'word'; }
function wordLower(t) { return isWordToken(t) ? t.text.toLowerCase() : null; }

/**
 * Apply the filter. Returns { raw, filtered, tokens, removedCount }.
 * tokens mirrors the input tokens with removed flags (for diff mode).
 */
export function filterTranscript(raw, options = {}) {
  const fillers = Array.isArray(options.fillers) ? options.fillers : DEFAULT_FILLERS;
  const singleFillers = new Set(fillers.filter(f => !f.includes(' ')).map(f => f.toLowerCase()));
  const phraseFillers = new Set(fillers.filter(f => f.includes(' ')).map(f => f.trim()));

  const tokens = tokenize(raw || '');
  const n = tokens.length;
  const removed = new Array(n).fill(false);
  const reason = new Array(n).fill(null);

  // Step 3: strip fillers (single-word tokens and exact multi-word phrases)
  for (let i = 0; i < n; i++) {
    if (removed[i] || !isWordToken(tokens[i])) continue;
    if (singleFillers.has(wordLower(tokens[i]))) {
      removed[i] = true; reason[i] = 'filler';
    }
  }
  for (const phrase of phraseFillers) {
    const parts = phrase.split(/\s+/).map(p => p.toLowerCase()).filter(Boolean);
    if (parts.length < 2) continue;
    for (let i = 0; i <= n - parts.length; i++) {
      let match = true;
      for (let k = 0; k < parts.length; k++) {
        if (!isWordToken(tokens[i + k]) || wordLower(tokens[i + k]) !== parts[k]) { match = false; break; }
      }
      if (match) {
        for (let k = 0; k < parts.length; k++) { removed[i + k] = true; reason[i + k] = 'filler'; }
      }
    }
  }

  // Step 4: collapse immediate consecutive duplicate word tokens
  for (let i = 1; i < n; i++) {
    if (removed[i] || !isWordToken(tokens[i])) continue;
    if (!isWordToken(tokens[i - 1]) || removed[i - 1]) continue;
    if (wordLower(tokens[i]) === wordLower(tokens[i - 1])) {
      removed[i] = true; reason[i] = 'duplicate';
    }
  }

  // Step 5: rejoin (single spaces; original word order/vocabulary/casing preserved)
  let filtered = '';
  for (let i = 0; i < n; i++) {
    if (removed[i]) continue;
    const t = tokens[i];
    if (t.kind === 'space') {
      if (filtered.length > 0) filtered += ' ';
    } else {
      filtered += t.text;
    }
  }
  filtered = filtered.trim();

  const tokenInfo = tokens.map((t, i) => ({ text: t.text, kind: t.kind, removed: !!removed[i], reason: reason[i] }));
  return { raw: raw || '', filtered, tokens: tokenInfo, removedCount: tokenInfo.filter(t => t.removed).length };
}
