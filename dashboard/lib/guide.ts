/**
 * The Model page as a guided read: seven chapters, each one level deeper than the last.
 * Placement is fixed by diagram type and section id, so the contents work without a
 * guide; `.hex/model/guide.json` only supplies the words. Pure (server and client).
 */
import type { Guide, GuideChapterId, Invariant, ProtocolModel } from './types';

export type SectionId =
  | 'overview'
  | 'actors'
  | 'assets'
  | 'privileges'
  | 'trust'
  | 'dependencies'
  | 'accounting'
  | 'invariants'
  | 'spec';

export type View =
  | { kind: 'chapter'; id: GuideChapterId }
  | { kind: 'diagram'; name: string }
  | { kind: 'section'; id: SectionId };

export const SECTION_LABEL: Record<SectionId, string> = {
  overview: 'Technical overview',
  actors: 'Actors',
  assets: 'Assets',
  privileges: 'Privileges',
  trust: 'Trust',
  dependencies: 'Dependencies',
  accounting: 'Accounting',
  invariants: 'Invariants',
  spec: 'Spec',
};

/** The model sections that exist for this audit, with their item counts. */
export function modelSections({
  model,
  invariants,
  spec,
  hasOverview,
}: {
  model: ProtocolModel | null;
  invariants: number;
  spec: number;
  hasOverview: boolean;
}): Array<{ id: SectionId; label: string; count: number | null }> {
  const out: Array<{ id: SectionId; count: number | null }> = [];
  if (hasOverview) out.push({ id: 'overview', count: null });
  if (model) {
    out.push({ id: 'actors', count: model.actors.length });
    out.push({ id: 'assets', count: model.assets.length });
    out.push({ id: 'privileges', count: model.privileges.length });
    out.push({ id: 'trust', count: model.trust_assumptions.length });
    out.push({ id: 'dependencies', count: model.external_dependencies.length });
    out.push({ id: 'accounting', count: model.accounting.length });
  }
  out.push({ id: 'invariants', count: invariants });
  if (spec) out.push({ id: 'spec', count: spec });
  return out.map((s) => ({ ...s, label: SECTION_LABEL[s.id] }));
}

/** A claim the skeptics could not confirm: where the model and the code disagree. */
export interface Contested {
  key: string;
  /** Section and item that open it, when it has one. */
  section: SectionId | null;
  item: string | null;
  kind: string;
  text: string;
  note: string;
}

export function contestedClaims(model: ProtocolModel | null, invariants: Invariant[]): Contested[] {
  const out: Contested[] = [];
  const add = (
    c: { claim_id: string; status?: string; note?: string },
    kind: string,
    text: string,
    section: SectionId | null,
    item: string | null,
  ) => {
    if (c.status === 'contested')
      out.push({ key: c.claim_id, section, item, kind, text, note: c.note ?? '' });
  };
  if (model) {
    model.actors.forEach((a) => add(a, 'Actor', a.name, 'actors', a.id));
    model.assets.forEach((a) => add(a, 'Asset', a.name, 'assets', a.id));
    model.privileges.forEach((p, i) =>
      add(p, 'Privilege', `${p.function.split('(')[0]}: ${p.effect}`, 'privileges', String(i)),
    );
    model.trust_assumptions.forEach((t) => add(t, 'Trust', t.text, 'trust', t.claim_id));
    model.external_dependencies.forEach((d) => add(d, 'Dependency', d.name, 'dependencies', d.id));
    model.accounting.forEach((a) =>
      add(a, 'Accounting', `${a.name}: ${a.equation}`, 'accounting', a.id),
    );
    model.state_machines.forEach((m) => add(m, 'State machine', m.entity, null, null));
    model.risky_flows.forEach((f) => add(f, 'Flow', f.name, null, null));
  }
  for (const inv of invariants)
    if (inv.verification?.status === 'contested')
      out.push({
        key: inv.id,
        section: 'invariants',
        item: inv.id,
        kind: `Invariant ${inv.id}`,
        text: inv.statement,
        note: inv.verification.note ?? '',
      });
  return out;
}

/** Whether a chapter has words of its own, beyond the pages placed in it. */
export function chapterHasText(
  id: GuideChapterId,
  ctx: { guide: Guide | null; summary: string; contested: number },
): boolean {
  if (ctx.guide?.chapters[id]?.body?.trim()) return true;
  if (id === 'plain') return Boolean(ctx.guide?.pitch?.trim() || ctx.summary.trim());
  if (id === 'normal') return Boolean(ctx.guide?.example?.steps.length);
  if (id === 'risks') return ctx.contested > 0;
  return false;
}

export const viewKeyOf = (v: View): string =>
  v.kind === 'chapter' ? `c:${v.id}` : v.kind === 'diagram' ? `d:${v.name}` : `s:${v.id}`;

export interface ChapterDef {
  id: GuideChapterId;
  title: string;
  question: string;
}

export const CHAPTERS: ChapterDef[] = [
  { id: 'plain', title: 'In plain words', question: 'What is it, and who is it for?' },
  { id: 'normal', title: 'A normal run', question: 'What happens when everything goes right?' },
  {
    id: 'parts',
    title: 'The moving parts',
    question: 'Who is involved, what holds value, and where does it sit?',
  },
  {
    id: 'power',
    title: 'Who’s in charge',
    question: 'Who can change things, and what do you have to trust?',
  },
  {
    id: 'books',
    title: 'Keeping the books',
    question: 'Which numbers must balance, and which states does it move through?',
  },
  {
    id: 'guarantees',
    title: 'What must always hold',
    question: 'Which rules will you test it against?',
  },
  {
    id: 'risks',
    title: 'Where it can break',
    question: 'How can the parts above be turned against users?',
  },
];

export const chapterIndex = (id: GuideChapterId) => CHAPTERS.findIndex((c) => c.id === id);

/**
 * Slots per chapter, in reading order: `d:<type>` takes every diagram of that type (index
 * order), `s:<id>` one section. Pictures come before the lists they summarize.
 */
const SLOTS: Record<GuideChapterId, string[]> = {
  plain: [],
  normal: ['d:flow'],
  parts: ['d:custody', 's:actors', 's:assets', 's:overview'],
  power: ['d:privilege', 's:privileges', 's:trust', 's:dependencies'],
  books: ['d:accounting', 's:accounting', 'd:state-machine'],
  guarantees: ['s:invariants'],
  risks: ['d:sequence', 's:spec'],
};

export function chapterOfDiagram(type: string): GuideChapterId {
  for (const c of CHAPTERS) if (SLOTS[c.id].includes(`d:${type}`)) return c.id;
  return 'parts';
}

export function chapterOfSection(id: SectionId): GuideChapterId {
  for (const c of CHAPTERS) if (SLOTS[c.id].includes(`s:${id}`)) return c.id;
  return 'parts';
}

export function chapterOfView(v: View, diagramType: (name: string) => string): GuideChapterId {
  if (v.kind === 'chapter') return v.id;
  if (v.kind === 'diagram') return chapterOfDiagram(diagramType(v.name));
  return chapterOfSection(v.id);
}

export interface TocPage {
  view: View;
  key: string;
  title: string;
}

export interface TocChapter extends ChapterDef {
  /** 1-based, among the chapters shown. */
  number: number;
  view: View;
  key: string;
  pages: TocPage[];
}

/**
 * The contents: every chapter that has pages or words, each with its pages. `plain` is
 * always first when anything at all is shown, since it is where a newcomer starts.
 */
export function buildToc({
  diagrams,
  sections,
  hasText,
}: {
  diagrams: Array<{ name: string; type: string; title: string }>;
  sections: Array<{ id: SectionId; label: string }>;
  hasText: (id: GuideChapterId) => boolean;
}): TocChapter[] {
  const out: TocChapter[] = [];
  for (const c of CHAPTERS) {
    const pages: TocPage[] = [];
    for (const slot of SLOTS[c.id]) {
      const [kind, id] = [slot.slice(0, 2), slot.slice(2)];
      if (kind === 'd:') {
        for (const d of diagrams)
          if (d.type === id)
            pages.push({
              view: { kind: 'diagram', name: d.name },
              key: `d:${d.name}`,
              title: d.title,
            });
      } else {
        const s = sections.find((x) => x.id === id);
        if (s)
          pages.push({ view: { kind: 'section', id: s.id }, key: `s:${s.id}`, title: s.label });
      }
    }
    // A diagram of a type no slot names still belongs somewhere: after the parts.
    if (c.id === 'parts')
      for (const d of diagrams)
        if (chapterOfDiagram(d.type) === 'parts' && !SLOTS.parts.includes(`d:${d.type}`))
          pages.push({
            view: { kind: 'diagram', name: d.name },
            key: `d:${d.name}`,
            title: d.title,
          });
    if (pages.length === 0 && !hasText(c.id)) continue;
    const view: View = { kind: 'chapter', id: c.id };
    out.push({ ...c, number: out.length + 1, view, key: viewKeyOf(view), pages });
  }
  return out;
}

/** The contents for an audit's model files: its sections, contested claims and chapters. */
export function assembleToc({
  model,
  invariants,
  specCount,
  guide,
  diagrams,
  hasOverview,
}: {
  model: ProtocolModel | null;
  invariants: Invariant[];
  specCount: number;
  guide: Guide | null;
  diagrams: Array<{ name: string; type: string; title: string }>;
  hasOverview: boolean;
}): {
  sections: Array<{ id: SectionId; label: string; count: number | null }>;
  contested: Contested[];
  toc: TocChapter[];
} {
  const sections = modelSections({
    model,
    invariants: invariants.length,
    spec: specCount,
    hasOverview,
  });
  const contested = contestedClaims(model, invariants);
  const toc = buildToc({
    diagrams,
    sections,
    hasText: (id) =>
      chapterHasText(id, { guide, summary: model?.summary ?? '', contested: contested.length }),
  });
  return { sections, contested, toc };
}

/** A Model page's URL. */
export const hrefOf = (v: View): string =>
  v.kind === 'chapter'
    ? `/model?c=${v.id}`
    : v.kind === 'diagram'
      ? `/model?d=${encodeURIComponent(v.name)}`
      : `/model?s=${v.id}`;

/** How far through the guided read a viewer is, and the first page they have not read. */
export function modelReadState<P extends { key: string }>(
  order: P[],
  read: Set<string>,
): { done: number; total: number; next: P | null; finished: boolean } {
  const done = order.filter((p) => read.has(p.key)).length;
  return {
    done,
    total: order.length,
    next: order.find((p) => !read.has(p.key)) ?? null,
    finished: order.length > 0 && done === order.length,
  };
}

/**
 * How long a page must have been open before moving on from it counts as reading it: half the
 * time a fast reader (400 words a minute) needs, and never under 6 s, so skimming with j
 * through the contents does not mark anything.
 */
export const readFloorMs = (words: number): number => Math.max(6000, Math.round(words * 75));

/** Every page in reading order: each chapter's own page, then the pages inside it. */
export function readingOrder(toc: TocChapter[]): Array<{ view: View; key: string; title: string }> {
  return toc.flatMap((c) => [{ view: c.view, key: c.key, title: c.title }, ...c.pages]);
}

// ─── Glossary ───────────────────────────────────────────────────────

export interface GlossaryEntry {
  term: string;
  plural?: string;
  plain: string;
  code?: string;
  chapter: GuideChapterId;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Terms a text in `chapter` may define on hover: the ones introduced by then. */
export function termsUpTo(glossary: GlossaryEntry[], chapter: GuideChapterId): GlossaryEntry[] {
  const at = chapterIndex(chapter);
  return glossary.filter((g) => chapterIndex(g.chapter) <= at);
}

/** One regex for every form of every term, longest first ("share price" before "share"). */
export function termMatcher(
  glossary: GlossaryEntry[],
): { re: RegExp; keyOf: (word: string) => string | undefined } | null {
  const forms = new Map<string, string>();
  for (const g of glossary) {
    const key = g.term.toLowerCase();
    for (const f of [g.term, g.plural ?? `${g.term}s`]) forms.set(f.toLowerCase(), key);
  }
  if (forms.size === 0) return null;
  const alts = [...forms.keys()].sort((a, b) => b.length - a.length).map(escapeRe);
  return {
    re: new RegExp(`(?<![\\w-])(?:${alts.join('|')})(?![\\w-])`, 'gi'),
    keyOf: (word) => forms.get(word.toLowerCase()),
  };
}

/** Keys of the glossary terms a text mentions (so a later text on the page can skip them). */
export function termsIn(text: string, glossary: GlossaryEntry[]): string[] {
  const m = termMatcher(glossary);
  if (!m) return [];
  return [...new Set([...text.matchAll(m.re)].map((x) => m.keyOf(x[0])!).filter(Boolean))];
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type MdNode = { type: string; value?: string; children?: MdNode[]; data?: any };

const SKIP = new Set(['inlineCode', 'code', 'link', 'linkReference', 'definition', 'html']);

/**
 * remark plugin: the first mention of each glossary term in a text becomes a `<dfn>`
 * (`data-term` = the term's key), which the page renders with a hover definition.
 * Code, links and later mentions stay as written.
 */
export function remarkGlossary(glossary: GlossaryEntry[]) {
  return () => (tree: MdNode) => {
    const m = termMatcher(glossary);
    if (!m) return;
    const used = new Set<string>();
    const walk = (node: MdNode) => {
      if (!node.children) return;
      const next: MdNode[] = [];
      for (const child of node.children) {
        if (SKIP.has(child.type)) {
          next.push(child);
          continue;
        }
        if (child.type !== 'text' || !child.value) {
          walk(child);
          next.push(child);
          continue;
        }
        const text = child.value;
        let last = 0;
        m.re.lastIndex = 0;
        for (let hit = m.re.exec(text); hit; hit = m.re.exec(text)) {
          const key = m.keyOf(hit[0]);
          if (!key || used.has(key)) continue;
          used.add(key);
          if (hit.index > last) next.push({ type: 'text', value: text.slice(last, hit.index) });
          next.push({
            type: 'emphasis',
            data: { hName: 'dfn', hProperties: { dataTerm: key } },
            children: [{ type: 'text', value: hit[0] }],
          });
          last = hit.index + hit[0].length;
        }
        if (last === 0) next.push(child);
        else if (last < text.length) next.push({ type: 'text', value: text.slice(last) });
      }
      node.children = next;
    };
    walk(tree);
  };
}
