// voiceFilter.ts — Deterministic, non-AI voice transcript filter.
// Rules from the blueprint:
//   - Remove um, uh, er, ah by default.
//   - like / you know optional and OFF.
//   - Collapse repeats such as "the the", but keep them across punctuation
//     and for verily, holy, amen, truly, very.
//   - Never rewrite reflections. Typed reflections saved verbatim.

const FILLER_DEFAULT_OFF = new Set(['um', 'uh', 'er', 'ah']);
const FILLER_OPTIONAL_OFF = new Set(['like', 'you know']);
const KEEP_REPEATS = new Set(['verily', 'holy', 'amen', 'truly', 'very']);

function stripPunct(word: string): string {
  return word.replace(/^[^a-z0-9]+|[^a-z0-9]+$/gi, '').toLowerCase();
}

function isPunctOnly(word: string): boolean {
  return /^[^a-z0-9]+$/.test(word);
}

export interface VoiceFilterResult {
  filtered: string;
  removed: string[];
}

export function filterTranscript(
  raw: string,
  opts: { removeFiller?: boolean; removeOptional?: boolean } = {},
): VoiceFilterResult {
  const { removeFiller = true, removeOptional = false } = opts;

  // Tokenize preserving whitespace/punctuation boundaries via split on spaces,
  // then rejoin with single spaces.
  const tokens = raw.split(/\s+/);
  const removed: string[] = [];
  const out: string[] = [];
  let prevKeptLower: string | null = null;
  let prevKeptHadTrailingPunct = false;

  for (const tok of tokens) {
    if (tok === '') continue;
    const core = stripPunct(tok);
    const lower = core.toLowerCase();

    // Default off fillers
    if (removeFiller && FILLER_DEFAULT_OFF.has(lower)) {
      removed.push(tok);
      continue;
    }
    // Optional fillers (off by default)
    if (removeOptional && FILLER_OPTIONAL_OFF.has(lower)) {
      removed.push(tok);
      continue;
    }

    // Collapse repeats: same word as previous kept, unless previous kept had
    // trailing punctuation (sentence boundary) or word is in KEEP_REPEATS.
    if (prevKeptLower !== null && lower === prevKeptLower) {
      if (KEEP_REPEATS.has(lower)) {
        out.push(tok);
        prevKeptLower = lower;
        prevKeptHadTrailingPunct = /[.,!?;:]$/.test(tok);
        continue;
      }
      if (!prevKeptHadTrailingPunct) {
        removed.push(tok);
        continue;
      }
    }

    out.push(tok);
    prevKeptLower = lower;
    prevKeptHadTrailingPunct = /[.,!?;:]$/.test(tok);
  }

  return { filtered: out.join(' '), removed };
}
