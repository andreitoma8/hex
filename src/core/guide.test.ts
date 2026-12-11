import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { GuideSchema } from './schema.js';
import { checkGuide, readGuide } from './model.js';

const GUIDE = {
  generated_at: '2026-12-11T00:00:00Z',
  pitch: 'A shared jar for one token.',
  chapters: { plain: { body: 'You put tokens in and get a receipt.' } },
  pages: { 'd:custody': 'Where the tokens sit.', 's:actors': 'Who uses it.' },
  glossary: [{ term: 'share', plural: 'shares', plain: 'Your receipt.', chapter: 'plain' }],
  example: {
    title: 'Alice uses the vault',
    quantities: [{ id: 'balance', label: 'Vault holds', unit: 'MCK' }],
    steps: [
      { text: 'Alice deposits 100.', ref: 'Vault.deposit(uint256)', state: { balance: '100' } },
    ],
  },
};

describe('GuideSchema', () => {
  it('fills defaults for a minimal guide', () => {
    const g = GuideSchema.parse({ generated_at: 'x' });
    expect(g).toMatchObject({ pitch: '', chapters: {}, pages: {}, glossary: [] });
    expect(g.example).toBeUndefined();
  });

  it('rejects an unknown chapter', () => {
    expect(
      GuideSchema.safeParse({ generated_at: 'x', chapters: { intro: { body: '' } } }).success,
    ).toBe(false);
    expect(
      GuideSchema.safeParse({
        generated_at: 'x',
        glossary: [{ term: 'a', plain: 'b', chapter: 'later' }],
      }).success,
    ).toBe(false);
  });
});

describe('checkGuide', () => {
  const ctx = { fnIds: new Set(['Vault.deposit(uint256)']), diagrams: new Set(['custody']) };

  it('accepts a guide whose refs all exist', () => {
    expect(checkGuide(GuideSchema.parse(GUIDE), ctx)).toEqual({ problems: [], warnings: [] });
  });

  it('flags unknown functions, pages, quantities and duplicate terms; warns on dashes', () => {
    const g = GuideSchema.parse({
      ...GUIDE,
      pitch: 'A jar \u2014 for tokens.',
      pages: { 'd:gone': 'x', 's:nope': 'y', bad: 'z' },
      glossary: [...GUIDE.glossary, { term: 'Share', plain: 'again', chapter: 'parts' }],
      example: {
        ...GUIDE.example,
        steps: [{ text: 'x', ref: 'Vault.nope()', state: { price: '1' } }],
      },
    });
    const r = checkGuide(g, ctx);
    expect(r.problems.join('\n')).toMatch(/unknown function id "Vault\.nope\(\)"/);
    expect(r.problems.join('\n')).toMatch(/unknown quantity "price"/);
    expect(r.problems.join('\n')).toMatch(/no diagram named "gone"/);
    expect(r.problems.join('\n')).toMatch(/no section "nope"/);
    expect(r.problems.join('\n')).toMatch(/"bad" must start with d: or s:/);
    expect(r.problems.join('\n')).toMatch(/"share" appears 2 times/);
    expect(r.warnings).toEqual(['guide.json pitch: contains an em or en dash']);
  });

  it('skips function checks without facts', () => {
    const g = GuideSchema.parse({
      ...GUIDE,
      example: { ...GUIDE.example, steps: [{ text: 'x', ref: 'Vault.nope()' }] },
    });
    expect(checkGuide(g, { ...ctx, fnIds: null }).problems).toEqual([]);
  });
});

describe('readGuide', () => {
  it('returns null without a guide and fills missing fields', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hex-guide-'));
    try {
      expect(readGuide(dir)).toBeNull();
      fs.mkdirSync(path.join(dir, 'model'));
      fs.writeFileSync(
        path.join(dir, 'model', 'guide.json'),
        JSON.stringify({ pitch: 'p', glossary: [{ term: 'x' }] }),
      );
      expect(readGuide(dir)).toEqual({
        generated_at: '',
        pitch: 'p',
        chapters: {},
        pages: {},
        glossary: [],
        example: undefined,
      });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
