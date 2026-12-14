import { describe, it, expect } from 'vitest';
import { alignWords, cleanForVoice, segment, spokenForm, wordAt, type Word } from './speech';

describe('spokenForm', () => {
  it('reads code identifiers as words', () => {
    expect(spokenForm('depositUnderlying', true)).toBe('deposit underlying');
    expect(spokenForm('ReserveManagerV2', true)).toBe('Reserve Manager V2');
    expect(spokenForm('MAX_AMOUNT', true)).toBe('max amount');
    expect(spokenForm('ALLOCATOR_ROLE')).toBe('allocator role');
    expect(spokenForm('XMLParser', true)).toBe('XML Parser');
  });
  it('leaves prose names as written', () => {
    expect(spokenForm('DiversiFi')).toBe('DiversiFi');
    expect(spokenForm('DFiUSD')).toBe('DFiUSD');
    expect(spokenForm('depositUnderlying')).toBe('depositUnderlying');
  });
  it('names symbols and units', () => {
    expect(spokenForm('0xA3227C5969757783154C60bF0bC1944180ed81B9')).toBe('address');
    expect(spokenForm('bps')).toBe('basis points');
    expect(spokenForm('nSLOC')).toBe('lines of code');
    expect(spokenForm('vault')).toBe('vault');
  });
});

describe('cleanForVoice', () => {
  it('drops argument placeholders and code marks', () => {
    expect(cleanForVoice('deposit(...) mints shares , then `withdraw()` burns them .')).toBe(
      'deposit mints shares, then withdraw burns them.',
    );
  });
});

describe('segment', () => {
  it('splits blocks into sentences and keeps every word on its piece slices', () => {
    // "The " | "share price" (a <dfn>) | " moves. It's fine." in one paragraph, then a heading.
    const s = segment([
      { text: 'The ', block: 0 },
      { text: 'share price', block: 0 },
      { text: " moves. It's fine.", block: 0 },
      { text: 'Next chapter', block: 1 },
    ]);
    expect(s.map((x) => x.say)).toEqual(['The share price moves.', "It's fine.", 'Next chapter']);
    expect(s[0].words.map((w) => w.text)).toEqual(['The', 'share', 'price', 'moves']);
    expect(s[0].words[1].spans).toEqual([{ piece: 1, start: 0, end: 5 }]);
    expect(s[0].words[3].spans).toEqual([{ piece: 2, start: 1, end: 6 }]);
  });

  it('keeps a word whole when it straddles two pieces', () => {
    const s = segment([
      { text: 'deposit', block: 0, code: true },
      { text: 'Underlying pulls.', block: 0 },
    ]);
    expect(s[0].words[0]).toMatchObject({
      text: 'depositUnderlying',
      say: 'deposit underlying',
      spans: [
        { piece: 0, start: 0, end: 7 },
        { piece: 1, start: 0, end: 10 },
      ],
    });
    expect(s[0].say).toBe('deposit underlying pulls.');
  });
});

const W = (...say: string[]): Word[] => say.map((s) => ({ text: s, say: s, spans: [] }));

describe('alignWords', () => {
  it('maps tokens to words one to one', () => {
    const t = alignWords(W('The', 'vault', 'pays'), [
      { text: 'The', start: 0.2, end: 0.3 },
      { text: 'vault', start: 0.3, end: 0.7 },
      { text: 'pays', start: 0.7, end: 1.0 },
      { text: '.', start: 1.0, end: 1.1 },
    ]);
    expect(t.map((x) => x.start)).toEqual([0.2, 0.3, 0.7]);
  });

  it('splits a token that covers two words, and joins tokens that make one word', () => {
    const t = alignWords(W('fee', 'adjusted', 'deposit underlying'), [
      { text: 'fee-adjusted', start: 1, end: 2.1 },
      { text: 'deposit', start: 2.1, end: 2.6 },
      { text: 'underlying', start: 2.6, end: 3.2 },
    ]);
    expect(t[0].start).toBe(1);
    expect(t[1].start).toBeCloseTo(1.3, 5);
    expect(t[2]).toEqual({ start: 2.1, end: 3.2 });
  });

  it('survives a spelling difference and fills untimed words from their neighbours', () => {
    const t = alignWords(W('one', 'thousand', 'shares'), [
      { text: 'one', start: 0, end: 0.3 },
      { text: 'thousend', start: 0.3, end: 0.8 },
      { text: 'shares', start: null, end: null },
    ]);
    expect(t[1].start).toBeCloseTo(0.3, 5);
    expect(t[2]).toEqual({ start: t[1].end, end: t[1].end });
  });
});

describe('wordAt', () => {
  it('finds the word that has most recently started', () => {
    const times = [
      { start: 0.2, end: 0.4 },
      { start: 0.4, end: 0.9 },
      { start: 0.9, end: 1.2 },
    ];
    expect(wordAt(times, 0.1)).toBe(-1);
    expect(wordAt(times, 0.4)).toBe(1);
    expect(wordAt(times, 5)).toBe(2);
  });
});
