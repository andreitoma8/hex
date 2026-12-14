import { describe, it, expect } from 'vitest';
import { detectTts, ttsCandidates } from './tts.js';

describe('detectTts', () => {
  it('tries HEX_TTS_PYTHON first, then python3 and python', () => {
    expect(ttsCandidates({ HEX_TTS_PYTHON: '/venv/bin/python' })).toEqual([
      '/venv/bin/python',
      'python3',
      'python',
    ]);
    expect(ttsCandidates({})).toEqual(['python3', 'python']);
  });

  it('returns the first Python that has Kokoro, or null', () => {
    const tried: string[] = [];
    const has = (p: string) => (tried.push(p), p === 'python3');
    expect(detectTts({ HEX_TTS_PYTHON: '/venv/bin/python' }, has)).toEqual({ python: 'python3' });
    expect(tried).toEqual(['/venv/bin/python', 'python3']);
    expect(detectTts({}, () => false)).toBeNull();
  });
});
