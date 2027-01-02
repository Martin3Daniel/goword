import { describe, expect, it } from 'vitest';
import { appendFinalTranscript, buildDictationTranscript } from '@/services/speechTranscript';

describe('speech transcript accumulation', () => {
  it('appends finalized segments across pauses and restarts', () => {
    expect(appendFinalTranscript('Hello there', 'I learned something new')).toBe(
      'Hello there I learned something new',
    );
    expect(appendFinalTranscript('Hello there I learned', 'something new')).toBe(
      'Hello there I learned something new',
    );
  });

  it('ignores empty finalized segments', () => {
    expect(appendFinalTranscript('Hello', '   ')).toBe('Hello');
  });

  it('keeps the final transcript when interim speech arrives', () => {
    expect(buildDictationTranscript('Hello there', 'I am')).toBe('Hello there I am');
    expect(buildDictationTranscript('Hello there I am', 'new words')).toBe(
      'Hello there I am new words',
    );
  });

  it('returns interim only when no final transcript exists', () => {
    expect(buildDictationTranscript('', 'hello there')).toBe('hello there');
  });
});