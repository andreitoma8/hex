import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ReactMarkdown from 'react-markdown';
import {
  buildToc,
  chapterOfDiagram,
  readingOrder,
  remarkGlossary,
  termsIn,
  termsUpTo,
  type GlossaryEntry,
  type SectionId,
  modelReadState,
  hrefOf,
  readFloorMs,
} from './guide';
import { hiddenIds, mergeHidden } from './diagram-filter';

const DIAGRAMS = [
  { name: 'accounting-share-price', type: 'accounting', title: 'What moves the price' },
  { name: 'custody', type: 'custody', title: 'Where the money sits' },
  { name: 'privilege', type: 'privilege', title: 'Who can hurt depositors' },
  { name: 'sequence-donation', type: 'sequence', title: 'Donation attack' },
  { name: 'state-machine-vault', type: 'state-machine', title: 'Lifecycle' },
  { name: 'flow-deposit', type: 'flow', title: 'A deposit and a withdrawal' },
  { name: 'oddity', type: 'something-new', title: 'Odd one' },
];
const SECTIONS: Array<{ id: SectionId; label: string }> = [
  { id: 'overview', label: 'Technical overview' },
  { id: 'actors', label: 'Actors' },
  { id: 'assets', label: 'Assets' },
  { id: 'privileges', label: 'Privileges' },
  { id: 'trust', label: 'Trust' },
  { id: 'accounting', label: 'Accounting' },
  { id: 'invariants', label: 'Invariants' },
];

describe('buildToc', () => {
  const toc = buildToc({ diagrams: DIAGRAMS, sections: SECTIONS, hasText: (id) => id === 'plain' });

  it('places pages by type, simplest chapter first', () => {
    expect(toc.map((c) => [c.id, c.number, c.pages.map((p) => p.key)])).toEqual([
      ['plain', 1, []],
      ['normal', 2, ['d:flow-deposit']],
      ['parts', 3, ['d:custody', 's:actors', 's:assets', 's:overview', 'd:oddity']],
      ['power', 4, ['d:privilege', 's:privileges', 's:trust']],
      ['books', 5, ['d:accounting-share-price', 's:accounting', 'd:state-machine-vault']],
      ['guarantees', 6, ['s:invariants']],
      ['risks', 7, ['d:sequence-donation']],
    ]);
  });

  it('drops chapters with neither pages nor words, and renumbers', () => {
    const t = buildToc({
      diagrams: [DIAGRAMS[1]],
      sections: [{ id: 'invariants', label: 'Invariants' }],
      hasText: (id) => id === 'plain',
    });
    expect(t.map((c) => `${c.number}:${c.id}`)).toEqual(['1:plain', '2:parts', '3:guarantees']);
  });

  it('reads each chapter page before its pages', () => {
    const order = readingOrder(toc).map((p) => p.key);
    expect(order.slice(0, 5)).toEqual([
      'c:plain',
      'c:normal',
      'd:flow-deposit',
      'c:parts',
      'd:custody',
    ]);
    expect(order.at(-1)).toBe('d:sequence-donation');
  });

  it('sends unknown diagram types to the parts', () => {
    expect(chapterOfDiagram('flow')).toBe('normal');
    expect(chapterOfDiagram('sequence')).toBe('risks');
    expect(chapterOfDiagram('nope')).toBe('parts');
  });
});

const GLOSSARY: GlossaryEntry[] = [
  { term: 'share', plain: 'Your receipt.', chapter: 'plain' },
  { term: 'share price', plain: 'What one share is worth.', chapter: 'normal' },
  { term: 'underlying', plain: 'The token it holds.', chapter: 'parts' },
];

// The way the page renders guide text: react-markdown with the glossary plugin.
const render = (md: string, g = GLOSSARY) =>
  renderToStaticMarkup(createElement(ReactMarkdown, { remarkPlugins: [remarkGlossary(g)] }, md));

describe('remarkGlossary', () => {
  it('marks the first mention only, longest term first, plurals included', () => {
    const html = render('Shares go up. The share price moves; a share is a share.');
    expect(html).toBe(
      '<p><dfn data-term="share">Shares</dfn> go up. The <dfn data-term="share price">share price</dfn> moves; a share is a share.</p>',
    );
  });

  it('leaves code, links and word fragments alone', () => {
    const html = render('`share` and [share](x) and shareholder, then share.');
    expect(html).toContain('<code>share</code>');
    expect(html).toContain('<a href="x">share</a>');
    expect(html).toContain('shareholder, then <dfn data-term="share">share</dfn>.');
  });

  it('lists the terms a text mentions, longest form first', () => {
    expect(termsIn('The share price of shares.', GLOSSARY).sort()).toEqual([
      'share',
      'share price',
    ]);
    expect(termsIn('Nothing here.', GLOSSARY)).toEqual([]);
  });

  it('only defines terms introduced by the current chapter', () => {
    expect(termsUpTo(GLOSSARY, 'normal').map((g) => g.term)).toEqual(['share', 'share price']);
    expect(render('The underlying.', termsUpTo(GLOSSARY, 'normal'))).toBe('<p>The underlying.</p>');
  });
});

describe('hidden risk notes', () => {
  const full = [
    {
      id: 'vault',
      type: 'rectangle',
      customData: { hexNode: 'vault' },
      boundElements: [{ id: 'lead', type: 'arrow' }],
    },
    {
      id: 'n0',
      type: 'rectangle',
      customData: { hexNode: 'note-0' },
      boundElements: [{ id: 'n0t', type: 'text' }],
    },
    { id: 'n0t', type: 'text', containerId: 'n0' },
    { id: 'n0num', type: 'ellipse', customData: { hexNode: 'note-0-num' } },
    { id: 'n0at', type: 'ellipse', customData: { hexNode: 'note-0-at' } },
    {
      id: 'lead',
      type: 'arrow',
      startBinding: { elementId: 'vault' },
      endBinding: { elementId: 'n0' },
    },
    { id: 'n1', type: 'rectangle', customData: { hexNode: 'note-1' } },
  ];

  it('finds the note, its callouts, its label and leader lines', () => {
    expect([...hiddenIds(full, ['note-0'])].sort()).toEqual(['lead', 'n0', 'n0at', 'n0num', 'n0t']);
  });

  it('can hold back the scene takeaway, never the title', () => {
    const scene = [
      { id: 't', type: 'text', customData: { hexHeader: 'title' } },
      { id: 'k', type: 'text', customData: { hexHeader: 'takeaway' } },
    ];
    expect([...hiddenIds(scene, ['takeaway'])]).toEqual(['k']);
  });

  it('merges edits back in original order, keeping hidden notes and their bindings', () => {
    const hidden = hiddenIds(full, ['note-0']);
    const visible = [
      { ...full[0], x: 10, boundElements: [] },
      { ...full[6], isDeleted: true },
      { id: 'new', type: 'text' },
    ];
    const merged = mergeHidden(full, visible, hidden);
    expect(merged.map((e) => e.id)).toEqual(['vault', 'n0', 'n0t', 'n0num', 'n0at', 'lead', 'new']);
    expect(merged[0]).toMatchObject({ x: 10, boundElements: [{ id: 'lead', type: 'arrow' }] });
  });
});

describe('modelReadState and hrefOf', () => {
  const order = [{ key: 'c:plain' }, { key: 'd:custody' }, { key: 's:actors' }];
  it('counts read pages and finds the first unread one', () => {
    expect(modelReadState(order, new Set())).toEqual({
      done: 0,
      total: 3,
      next: { key: 'c:plain' },
      finished: false,
    });
    expect(modelReadState(order, new Set(['c:plain', 's:actors', 'x:other']))).toMatchObject({
      done: 2,
      next: { key: 'd:custody' },
      finished: false,
    });
    expect(modelReadState(order, new Set(order.map((p) => p.key)))).toMatchObject({
      done: 3,
      next: null,
      finished: true,
    });
    expect(modelReadState([], new Set()).finished).toBe(false);
  });
  it('links each kind of page', () => {
    expect(hrefOf({ kind: 'chapter', id: 'plain' })).toBe('/model?c=plain');
    expect(hrefOf({ kind: 'diagram', name: 'custody vault' })).toBe('/model?d=custody%20vault');
    expect(hrefOf({ kind: 'section', id: 'actors' })).toBe('/model?s=actors');
  });
});

describe('readFloorMs', () => {
  it('asks for half a fast reader’s time, never under 6 seconds', () => {
    expect(readFloorMs(0)).toBe(6000);
    expect(readFloorMs(40)).toBe(6000);
    expect(readFloorMs(300)).toBe(22500);
    expect(readFloorMs(1000)).toBe(75000);
  });
});
