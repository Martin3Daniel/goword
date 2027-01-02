export function appendFinalTranscript(finalTranscript: string, segment: string): string {
  const clean = segment.replace(/\s+/g, ' ').trim();
  if (!clean) return finalTranscript.trim();
  const base = finalTranscript.trim();
  return base ? `${base} ${clean}` : clean;
}

export function buildDictationTranscript(
  finalTranscript: string,
  interimTranscript: string,
): string {
  const final = finalTranscript.trim();
  const interim = interimTranscript.replace(/\s+/g, ' ').trim();
  if (!final) return interim;
  if (!interim) return final;
  return `${final} ${interim}`;
}