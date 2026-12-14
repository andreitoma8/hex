'use client';

import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTheme } from 'next-themes';
import { ScrollArea, SplitView, Toolbar } from '@/components/ui/SplitView';
import { Inspector, InspectorSection } from '@/components/ui/Inspector';
import { ListRow } from '@/components/ui/ListRow';
import { Dot, SeverityDot } from '@/components/ui/SeverityDot';
import { StateGlyph, STATE_LABEL } from '@/components/ui/StateGlyph';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ProgressRing } from '@/components/ui/ProgressRing';
import { useToast } from '@/components/ui/Toast';
import { IconCheck, IconPause, IconSpeaker } from '@/components/ui/Icons';
import { CodeReference } from '@/components/CodeReference';
import { InlineMarkdown, MarkdownRenderer } from '@/components/MarkdownRenderer';
import { GlossaryProvider, GuideText } from '@/components/GuideText';
import { Kbd } from '@/components/ui/Kbd';
import { splitOverview } from '@/lib/overview';
import type { CanvasHandle, CanvasSelection } from '@/components/DiagramCanvas';
import { useHotkeys } from '@/lib/hotkeys';
import { setFocus } from '@/lib/focus';
import { replaceQuery } from '@/lib/url';
import { sendJson } from '@/lib/api';
import { cn } from '@/lib/cn';
import {
  SECTION_LABEL,
  chapterOfView,
  readingOrder,
  viewKeyOf,
  type Contested,
  type SectionId,
  type TocChapter,
  type View,
  readFloorMs,
} from '@/lib/guide';
import { useReadPages } from '@/lib/read-progress';
import { collectPieces } from '@/lib/speech';
import { ListenBar, useListen, VoiceMissing } from '@/components/ListenPlayer';
import { ChapterView, ReadDot } from './ChapterView';
import type {
  CardRef,
  DiagramIndexEntry,
  Guide,
  GuideChapterId,
  Invariant,
  ProtocolModel,
  ReviewState,
} from '@/lib/types';

const DiagramCanvas = dynamic(() => import('@/components/DiagramCanvas'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center text-caption text-text-tertiary">
      Loading canvas…
    </div>
  ),
});

export interface DiagramEntry extends DiagramIndexEntry {
  mtime: number;
  /** Scene node ids of the spec's risk annotations (`note-<i>`). */
  risks: string[];
}

export interface FnInfo {
  id: string;
  contract: string;
  name: string;
  signature: string;
  visibility: string;
  file: string;
  line_start: number;
  line_end: number;
  is_entry_point: boolean;
  callers: number;
  callees: number;
}

export interface ContractInfo {
  name: string;
  kind: string;
  file: string;
  line_start: number;
  line_end: number;
  functions: number;
  entry_points: number;
}

export interface SpecItem {
  id: string;
  source: string;
  spec_text: string;
  status: 'CONFORMS' | 'DEVIATES' | 'PARTIAL' | 'UNVERIFIABLE' | 'UNDOCUMENTED';
  finding: string;
  code_location?: { file: string; line_start?: number; line_end?: number };
  severity_hint?: string;
  confidence?: string;
}

interface Evidence {
  file: string;
  line_start: number;
  line_end?: number;
}

const SECTION_HINT: Record<SectionId, string> = {
  overview: 'The same system in auditor’s terms: what the report’s System Overview is built from.',
  actors: 'Who interacts with the protocol, and how far each is trusted.',
  assets: 'What holds value, where it sits, and which functions move it.',
  privileges: 'What each privileged role can do, at worst.',
  trust: 'What has to be true outside the code for the protocol to be safe.',
  dependencies: 'External systems the protocol relies on, and how they fail.',
  accounting: 'The equations that must balance, and who moves each term.',
  invariants:
    'Properties that must always hold. Accept the ones you agree with; they feed /ai-audit and the fuzzer.',
  spec: 'How the code measures up against its documentation and standards.',
};

type SectionInfo = { id: SectionId; label: string; count: number | null };

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

const CLAIM: Record<string, { label: string; color: string }> = {
  verified: { label: 'Verified', color: 'var(--success)' },
  contested: { label: 'Contested', color: 'var(--high)' },
  unverified: { label: 'Unverified', color: 'var(--neutral)' },
};

const SPEC: Record<string, { label: string; color: string }> = {
  CONFORMS: { label: 'Conforms', color: 'var(--success)' },
  DEVIATES: { label: 'Deviates', color: 'var(--critical)' },
  PARTIAL: { label: 'Partial', color: 'var(--medium)' },
  UNVERIFIABLE: { label: 'Unverifiable', color: 'var(--neutral)' },
  UNDOCUMENTED: { label: 'Undocumented', color: 'var(--neutral)' },
};

const TEST: Record<string, { label: string; color: string }> = {
  passing: { label: 'passing', color: 'var(--success)' },
  failing: { label: 'failing', color: 'var(--critical)' },
  broken: { label: 'broken', color: 'var(--high)' },
  not_written: { label: 'not written', color: 'var(--neutral)' },
};

const INV_STATUS: Record<string, string> = {
  proposed: 'Proposed',
  accepted: 'Accepted',
  rejected: 'Rejected',
};

const short = (id: string) => id.split('(')[0];

function ClaimStatus({ status }: { status?: string }) {
  const c = CLAIM[status ?? 'unverified'] ?? CLAIM.unverified;
  return (
    <span className="inline-flex items-center gap-1.5 text-caption text-text-tertiary">
      <Dot color={c.color} />
      {c.label}
    </span>
  );
}

export function ModelClient({
  model,
  guide,
  toc,
  sections,
  contested,
  overview,
  projectName,
  invariants,
  spec,
  diagrams,
  fns,
  contracts,
  states,
  cards,
  cardsByFn,
}: {
  model: ProtocolModel | null;
  guide: Guide | null;
  toc: TocChapter[];
  sections: SectionInfo[];
  contested: Contested[];
  overview: string | null;
  projectName: string;
  invariants: Invariant[];
  spec: SpecItem[] | null;
  diagrams: DiagramEntry[];
  fns: Record<string, FnInfo>;
  contracts: Record<string, ContractInfo>;
  states: Record<string, string>;
  cards: Record<string, CardRef>;
  cardsByFn: Record<string, string[]>;
}) {
  const params = useSearchParams();
  const router = useRouter();
  const toast = useToast();
  const { resolvedTheme } = useTheme();
  const theme: 'light' | 'dark' = resolvedTheme === 'light' ? 'light' : 'dark';
  const progress = useReadPages(projectName);

  // ── The contents: chapters in depth order, each page inside one ──
  const order = useMemo(() => readingOrder(toc), [toc]);
  const typeOf = useCallback(
    (name: string) => diagrams.find((d) => d.name === name)?.type ?? '',
    [diagrams],
  );
  const chapterOf = (v: View): TocChapter | undefined =>
    toc.find((c) => c.id === chapterOfView(v, typeOf));
  const overviewBody = useMemo(
    () => (overview?.trim() ? splitOverview(overview, projectName).body : ''),
    [overview, projectName],
  );

  /** The page the URL names, or null: then the reader lands where they left off. */
  const viewFromParams = useCallback((): View | null => {
    const c = params.get('c');
    if (c && toc.some((x) => x.id === c)) return { kind: 'chapter', id: c as GuideChapterId };
    const d = params.get('d');
    if (d && diagrams.some((x) => x.name === d)) return { kind: 'diagram', name: d };
    const s = params.get('s');
    if (s && sections.some((x) => x.id === s)) return { kind: 'section', id: s as SectionId };
    return null;
  }, [params, toc, diagrams, sections]);

  const [view, setView] = useState<View | null>(viewFromParams);
  const [item, setItem] = useState<string | null>(() => params.get('id'));
  const [canvasSel, setCanvasSel] = useState<CanvasSelection | null>(null);

  // First unread page in reading order; when everything is read, the last page visited.
  useEffect(() => {
    if (!progress.ready || view) return;
    const target =
      order.find((p) => !progress.read.has(p.key)) ??
      order.find((p) => p.key === progress.last) ??
      order[0];
    if (target) setView(target.view);
  }, [progress.ready]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (params.get('c') || params.get('d') || params.get('s')) {
      const v = viewFromParams();
      if (v) {
        setView(v);
        setItem(params.get('id'));
      }
    }
  }, [params]); // eslint-disable-line react-hooks/exhaustive-deps

  const viewKey = view ? viewKeyOf(view) : '';
  useEffect(() => {
    if (!view) return;
    if (view.kind === 'chapter') replaceQuery({ c: view.id, d: null, s: null, id: null });
    else if (view.kind === 'diagram') replaceQuery({ d: view.name, c: null, s: null, id: null });
    else replaceQuery({ s: view.id, c: null, d: null, id: item });
  }, [viewKey, item]); // eslint-disable-line react-hooks/exhaustive-deps

  // Looking around never marks a page read; see `advance` and Listen's page end below.
  const openedAt = useRef(Date.now());
  useEffect(() => {
    if (!viewKey) return;
    progress.markVisited(viewKey);
    openedAt.current = Date.now();
  }, [viewKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const open = (v: View, it: string | null = null) => {
    setView(v);
    setItem(it);
    setCanvasSel(null);
  };

  const at = order.findIndex((p) => p.key === viewKey);
  const next = at >= 0 ? (order[at + 1] ?? null) : null;
  const prev = at > 0 ? order[at - 1] : null;

  /**
   * Move on to the next page (Continue, Next, j). The page counts as read only if it has been
   * open long enough to read its words; a quick skim does not.
   */
  const advance = () => {
    const root = document.querySelector('main [data-tts-root]');
    const words = root
      ? collectPieces(root)
          .pieces.map((p) => p.text)
          .join(' ')
          .split(/\s+/)
          .filter(Boolean).length
      : 0;
    const longEnough = Date.now() - openedAt.current >= readFloorMs(words);
    if (viewKey && longEnough) progress.markRead(viewKey);
    if (next) return open(next.view);
    // The last page: finishing it finishes the model (Today then starts with the code).
    toast(
      longEnough
        ? {
            message: 'Model read. Today now starts with the code.',
            action: { label: 'Go to Today', onClick: () => router.push('/') },
          }
        : { message: 'Give this last page a moment, then finish.' },
    );
  };

  // Listen: the page read aloud by the local voice, word by word, turning pages as it goes.
  const listen = useListen({
    pageKey: viewKey,
    onPageEnd: () => {
      if (viewKey) progress.markRead(viewKey);
      if (!next) return false;
      open(next.view);
      return true;
    },
    onError: (e) =>
      toast({
        message: e instanceof VoiceMissing && e.command ? `${e.message} ${e.command}` : e.message,
        tone: 'error',
      }),
  });

  useHotkeys({
    j: () => advance(),
    k: () => prev && open(prev.view),
    l: () => listen.toggle(),
    '[': () => listen.step(-1),
    ']': () => listen.step(1),
    Escape: () => {
      if (listen.status !== 'idle') return listen.stop();
      setItem(null);
      setCanvasSel(null);
    },
  });

  // ── Invariant status (optimistic) ──
  const [invOverride, setInvOverride] = useState<Record<string, Invariant['status']>>({});
  useEffect(() => setInvOverride({}), [invariants]);
  const invs = useMemo(
    () => invariants.map((i) => (invOverride[i.id] ? { ...i, status: invOverride[i.id] } : i)),
    [invariants, invOverride],
  );
  const setInvariant = useCallback(
    async (inv: Invariant, status: Invariant['status']) => {
      const prev = inv.status;
      setInvOverride((o) => ({ ...o, [inv.id]: status }));
      try {
        await sendJson(`/api/invariants/${encodeURIComponent(inv.id)}`, { status });
        toast({
          message: `${inv.id} ${INV_STATUS[status].toLowerCase()}`,
          action: {
            label: 'Undo',
            onClick: () => {
              setInvOverride((o) => ({ ...o, [inv.id]: prev }));
              void sendJson(`/api/invariants/${encodeURIComponent(inv.id)}`, { status: prev }).then(
                () => router.refresh(),
              );
            },
          },
        });
        router.refresh();
      } catch (err) {
        setInvOverride((o) => ({ ...o, [inv.id]: prev }));
        toast({ message: (err as Error).message, tone: 'error' });
      }
    },
    [router, toast],
  );

  // ── Focus bridge ──
  useEffect(() => {
    if (view?.kind !== 'diagram' || !canvasSel) return;
    const ref = canvasSel.ref ?? canvasSel.node ?? '';
    if (!ref) return;
    const fn = resolveFn(ref, fns);
    setFocus({
      ref: fn?.id ?? ref,
      kind: 'diagram_node',
      label: canvasSel.label || ref,
      ...(fn ? { file: fn.file, line_start: fn.line_start, line_end: fn.line_end } : {}),
    });
  }, [canvasSel]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (view?.kind !== 'section' || !item) return;
    if (view.id === 'invariants') {
      const inv = invariants.find((i) => i.id === item);
      if (inv) setFocus({ ref: inv.id, kind: 'invariant', label: inv.statement });
    } else if (view.id === 'privileges' && model) {
      const p = model.privileges[Number(item)];
      const fn = p ? fns[p.function] : undefined;
      if (p)
        setFocus({
          ref: p.function,
          kind: 'function',
          label: p.function,
          ...(fn ? { file: fn.file, line_start: fn.line_start, line_end: fn.line_end } : {}),
        });
    }
  }, [viewKey, item]); // eslint-disable-line react-hooks/exhaustive-deps

  const diagram =
    view?.kind === 'diagram' ? (diagrams.find((d) => d.name === view.name) ?? null) : null;

  /** The guide's plain lead for a page, else the section hint or the diagram takeaway. */
  const leadOf = useCallback(
    (key: string): string | undefined => {
      const g = guide?.pages[key]?.trim();
      if (g) return g;
      if (key.startsWith('s:')) return SECTION_HINT[key.slice(2) as SectionId];
      return diagrams.find((d) => `d:${d.name}` === key)?.takeaway;
    },
    [guide, diagrams],
  );

  // ── Inspector ──
  let inspector: React.ReactNode;
  const ctx = { model, invariants: invs, fns, contracts, states, cards, cardsByFn, spec };
  if (view?.kind === 'diagram' && canvasSel) {
    inspector = (
      <EntityInspector
        sel={canvasSel}
        ctx={ctx}
        onClose={() => setCanvasSel(null)}
        onOpenSection={(id, it) => open({ kind: 'section', id }, it)}
      />
    );
  } else if (view?.kind === 'section' && item !== null) {
    inspector = (
      <ItemInspector
        section={view.id}
        item={item}
        ctx={ctx}
        onClose={() => setItem(null)}
        onInvariant={setInvariant}
      />
    );
  }

  const read = progress.read;
  const list = (
    <nav aria-label="Chapters" className="min-h-0 flex-1 overflow-y-auto px-2 pb-6 pt-2">
      {toc.map((c) => {
        const keys = [c.key, ...c.pages.map((p) => p.key)];
        const done = keys.filter((k) => read.has(k)).length;
        return (
          <div key={c.id} className="mb-2">
            <ListRow
              selected={viewKey === c.key}
              onClick={() => open(c.view)}
              leading={
                <span className="w-3.5 text-right text-caption tabular-nums text-text-tertiary">
                  {c.number}
                </span>
              }
              title={c.title}
              titleClassName="font-medium"
              trailing={
                <span title={`${done} of ${keys.length} read`}>
                  <ProgressRing
                    pct={Math.round((done / keys.length) * 100)}
                    size={14}
                    stroke={2}
                    label={false}
                    color="var(--text-tertiary)"
                  />
                </span>
              }
            />
            {c.pages.map((p) => {
              const v = p.view;
              const d = v.kind === 'diagram' ? diagrams.find((x) => x.name === v.name) : undefined;
              const s = v.kind === 'section' ? sections.find((x) => x.id === v.id) : undefined;
              return (
                <ListRow
                  key={p.key}
                  dense
                  className="pl-[30px]"
                  selected={viewKey === p.key}
                  onClick={() => open(p.view)}
                  leading={<ReadDot read={read.has(p.key)} />}
                  title={p.title}
                  titleClassName={s?.count === 0 ? 'text-text-tertiary' : undefined}
                  trailing={
                    d ? (
                      d.stale ? (
                        <Dot
                          color="var(--medium)"
                          title="The model changed since you edited this diagram"
                        />
                      ) : d.in_report ? (
                        <span title="In the report">
                          <IconCheck className="h-3.5 w-3.5" />
                        </span>
                      ) : d.edited ? (
                        'Edited'
                      ) : undefined
                    ) : s && s.count !== null ? (
                      <span className="tabular-nums">{s.count}</span>
                    ) : undefined
                  }
                />
              );
            })}
          </div>
        );
      })}
    </nav>
  );

  const readCount = order.filter((p) => read.has(p.key)).length;
  const chapter = view ? chapterOf(view) : undefined;
  const eyebrow = chapter ? `Chapter ${chapter.number} · ${chapter.title}` : '';

  return (
    <GlossaryProvider glossary={guide?.glossary ?? []}>
      <SplitView
        toolbar={
          <Toolbar
            title="Model"
            meta={[projectName, progress.ready ? `${readCount} of ${order.length} read` : null]
              .filter(Boolean)
              .join(' · ')}
          >
            <Button onClick={listen.toggle} title="Read this page aloud, and keep going (l)">
              {listen.status === 'playing' ? (
                <IconPause className="h-4 w-4" />
              ) : (
                <IconSpeaker className="h-4 w-4" />
              )}
              {listen.status === 'playing'
                ? 'Pause'
                : listen.status === 'paused'
                  ? 'Resume'
                  : listen.status === 'loading'
                    ? 'Loading…'
                    : 'Listen'}
              <Kbd>l</Kbd>
            </Button>
            {view?.kind !== 'chapter' &&
              (next ? (
                <Button onClick={advance} title="Next page (j)">
                  <span className="max-w-[240px] truncate">Next: {next.title}</span>
                  <Kbd>j</Kbd>
                </Button>
              ) : (
                <Button onClick={advance} title="This is the last page (j)">
                  Finish reading
                  <Kbd>j</Kbd>
                </Button>
              ))}
          </Toolbar>
        }
        list={list}
        listWidth={264}
        inspector={inspector}
        inspectorFloating={view?.kind === 'diagram'}
      >
        {!view || !progress.ready ? (
          <div className="flex-1" />
        ) : view.kind === 'chapter' ? (
          (() => {
            const c = toc.find((x) => x.id === view.id)!;
            return (
              <ChapterView
                chapter={c}
                total={toc.length}
                guide={guide}
                summary={model?.summary ?? ''}
                contested={contested}
                fns={fns}
                read={read}
                leadOf={leadOf}
                next={next}
                onOpen={open}
                onContinue={advance}
              />
            );
          })()
        ) : view.kind === 'diagram' ? (
          diagram ? (
            <DiagramView
              key={diagram.name}
              entry={diagram}
              theme={theme}
              eyebrow={eyebrow}
              chapter={chapter?.id ?? 'parts'}
              lead={guide?.pages[`d:${diagram.name}`]?.trim() ?? ''}
              // A first read before "Where it can break" holds the risks back.
              holdRisks={chapter?.id !== 'risks' && !read.has(viewKey)}
              onSelect={setCanvasSel}
            />
          ) : (
            <EmptyState
              sentence="This diagram is gone. Rebuild diagrams to bring it back."
              command="hex diagram build"
            />
          )
        ) : (
          <SectionView
            id={view.id}
            ctx={ctx}
            eyebrow={eyebrow}
            chapter={chapter?.id ?? 'parts'}
            lead={guide?.pages[`s:${view.id}`]?.trim() ?? ''}
            overview={overviewBody}
            selected={item}
            onSelect={setItem}
            onInvariant={setInvariant}
          />
        )}
        <ListenBar listen={listen} raised={view?.kind === 'diagram'} />
      </SplitView>
    </GlossaryProvider>
  );
}

// ─── Diagram view ───────────────────────────────────────────────────

function DiagramView({
  entry,
  theme,
  eyebrow,
  chapter,
  lead,
  holdRisks,
  onSelect,
}: {
  entry: DiagramEntry;
  theme: 'light' | 'dark';
  eyebrow: string;
  chapter: GuideChapterId;
  /** The guide's plain lead: on a first read it stands in for the takeaway. */
  lead: string;
  holdRisks: boolean;
  onSelect: (s: CanvasSelection | null) => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const handle = useRef<CanvasHandle | null>(null);
  const [save, setSave] = useState<'saving' | 'saved' | 'error' | null>(null);
  const [inReport, setInReport] = useState(entry.in_report);
  const [busy, setBusy] = useState(false);
  const [styling, setStyling] = useState(false);
  const riskCount = entry.risks.length;
  // Decided once per visit: hidden on a first read, shown once revealed.
  const [hidden, setHidden] = useState(holdRisks && riskCount > 0);
  const [revealed, setRevealed] = useState(false);
  // The takeaway names the risks too; with a plain lead to stand in, it waits for them.
  const holdTakeaway = hidden && Boolean(lead);
  const hideNodes = useMemo(
    () => (hidden ? [...entry.risks, ...(lead ? ['takeaway'] : [])] : []),
    [hidden, entry.risks, lead],
  );
  useEffect(() => setInReport(entry.in_report), [entry.in_report]);
  useEffect(() => {
    if (save !== 'saved') return;
    const t = setTimeout(() => setSave(null), 1600);
    return () => clearTimeout(t);
  }, [save]);

  const onReady = useCallback((h: CanvasHandle | null) => {
    handle.current = h;
  }, []);
  const onSaved = useCallback(
    (s: 'saving' | 'saved' | 'error') => {
      setSave(s);
      if (s === 'saved') router.refresh();
    },
    [router],
  );

  const addToReport = async () => {
    if (!handle.current) return;
    setBusy(true);
    try {
      const blob = await handle.current.exportPng();
      const res = await fetch(`/api/diagrams/${encodeURIComponent(entry.name)}/export`, {
        method: 'POST',
        headers: { 'Content-Type': 'image/png' },
        body: blob,
      });
      if (!res.ok) throw new Error('Could not write the figure');
      setInReport(true);
      toast({ message: `Added to the report as figures/${entry.name}.png` });
      router.refresh();
    } catch (err) {
      toast({ message: (err as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const removeFromReport = async () => {
    setBusy(true);
    try {
      await fetch(`/api/diagrams/${encodeURIComponent(entry.name)}/export`, { method: 'DELETE' });
      setInReport(false);
      toast({
        message: 'Removed from the report',
        action: { label: 'Undo', onClick: () => void addToReport() },
      });
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const resolve = async (action: 'use-new' | 'keep-mine') => {
    try {
      await sendJson(`/api/diagrams/${encodeURIComponent(entry.name)}/resolve`, { action });
      toast({ message: action === 'use-new' ? 'Switched to the new layout' : 'Kept your edits' });
      router.refresh();
    } catch (err) {
      toast({ message: (err as Error).message, tone: 'error' });
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap items-start gap-x-6 gap-y-3 border-b border-border-subtle px-6 py-4">
        <div data-tts-root className="min-w-0 flex-1">
          {eyebrow && (
            <p data-tts-skip className="text-caption text-text-tertiary">
              {eyebrow}
            </p>
          )}
          <div className="mt-0.5 flex items-baseline gap-3">
            <h2 className="text-heading font-semibold text-text-primary">{entry.title}</h2>
            <span data-tts-skip className="text-caption text-text-tertiary">
              {save === 'saving'
                ? 'Saving…'
                : save === 'saved'
                  ? 'Saved'
                  : save === 'error'
                    ? "Couldn't save"
                    : entry.edited
                      ? 'Edited'
                      : ''}
            </span>
          </div>
          {lead && (
            <p className="mt-1 max-w-3xl text-body text-text-secondary">
              <GuideText text={lead} chapter={chapter} inline />
            </p>
          )}
          {!holdTakeaway && (
            <p
              className={cn(
                'mt-1 max-w-3xl text-body',
                lead ? 'text-text-tertiary' : 'text-text-secondary',
              )}
            >
              <InlineMarkdown>{entry.takeaway}</InlineMarkdown>
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            onClick={() => setStyling((v) => !v)}
            aria-pressed={styling}
            title="Show colors, strokes and fonts for the selected shapes"
            className={styling ? 'bg-surface-2 text-text-primary' : undefined}
          >
            Style
          </Button>
          {inReport ? (
            <Button
              onClick={removeFromReport}
              disabled={busy}
              aria-pressed
              title="Take this diagram out of the report"
            >
              <IconCheck className="h-4 w-4" /> In report
            </Button>
          ) : (
            <Button variant="primary" onClick={addToReport} disabled={busy}>
              {busy ? 'Exporting…' : 'Use in report'}
            </Button>
          )}
        </div>
      </div>
      {entry.stale && (
        <div className="fade-in flex shrink-0 flex-wrap items-center gap-3 border-b border-border-subtle bg-surface-1 px-6 py-2.5">
          <Dot color="var(--medium)" />
          <span className="flex-1 text-body text-text-secondary">
            The model changed since you edited this diagram.
          </span>
          <Button size="sm" variant="secondary" onClick={() => resolve('use-new')}>
            Use new layout
          </Button>
          <Button size="sm" variant="ghost" onClick={() => resolve('keep-mine')}>
            Keep mine
          </Button>
        </div>
      )}
      <div className={cn('hex-canvas relative min-h-0 flex-1', styling && 'hex-canvas--style')}>
        <DiagramCanvas
          name={entry.name}
          mtime={entry.mtime}
          theme={theme}
          onSelect={onSelect}
          onSaved={onSaved}
          onReady={onReady}
          hideNodes={hideNodes}
        />
        {riskCount > 0 && (hidden || revealed) && (
          <button
            type="button"
            onClick={() => {
              setHidden((h) => !h);
              setRevealed(true);
            }}
            title={hidden ? 'Show the risk notes (and the takeaway) on this diagram' : undefined}
            className="fade-in absolute bottom-4 left-1/2 z-10 inline-flex h-7 -translate-x-1/2 items-center gap-2 rounded-full border border-border-default bg-surface-1 px-3 text-caption text-text-secondary shadow-sm hover:bg-surface-2 hover:text-text-primary"
          >
            {hidden ? (
              <>
                <Dot color="var(--critical)" />
                {plural(riskCount, 'risk')} hidden ·{' '}
                <span className="font-medium text-text-primary">Show</span>
              </>
            ) : (
              'Hide risks'
            )}
          </button>
        )}
      </div>
    </div>
  );
}

// ─── Sections ───────────────────────────────────────────────────────

interface Ctx {
  model: ProtocolModel | null;
  invariants: Invariant[];
  fns: Record<string, FnInfo>;
  contracts: Record<string, ContractInfo>;
  states: Record<string, string>;
  cards: Record<string, CardRef>;
  cardsByFn: Record<string, string[]>;
  spec: SpecItem[] | null;
}

interface RowSpec {
  key: string;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  trailing?: React.ReactNode;
  actions?: React.ReactNode;
}

function SectionView({
  id,
  ctx,
  eyebrow,
  chapter,
  lead,
  overview,
  selected,
  onSelect,
  onInvariant,
}: {
  id: SectionId;
  ctx: Ctx;
  eyebrow: string;
  chapter: GuideChapterId;
  /** The guide's plain words for this page, before the auditor's list. */
  lead: string;
  /** The technical overview's body (overview.md without its H1). */
  overview: string;
  selected: string | null;
  onSelect: (k: string) => void;
  onInvariant: (inv: Invariant, s: Invariant['status']) => void;
}) {
  const m = ctx.model;
  let rows: RowSpec[] = [];
  let empty = '';
  switch (id) {
    case 'actors':
      rows = (m?.actors ?? []).map((a) => ({
        key: a.id,
        title: a.name,
        subtitle: `${a.kind.replace('_', ' ')} · ${a.trust.replace('_', ' ')}${
          a.powers.length
            ? ` · ${a.powers
                .map(short)
                .map((p) => p.split('.').pop())
                .join(', ')}`
            : ''
        }`,
        trailing: <ClaimStatus status={a.status} />,
      }));
      empty = 'No actors in the model yet.';
      break;
    case 'assets':
      rows = (m?.assets ?? []).map((a) => ({
        key: a.id,
        title: a.name,
        subtitle: `${a.kind}${a.held_by.length ? ` · held by ${a.held_by.join(', ')}` : ''}${a.moved_by.length ? ` · moved by ${a.moved_by.map((f) => short(f).split('.').pop()).join(', ')}` : ''}`,
        trailing: <ClaimStatus status={a.status} />,
      }));
      empty = 'No assets in the model yet.';
      break;
    case 'privileges':
      rows = (m?.privileges ?? []).map((p, i) => ({
        key: String(i),
        title: (
          <span>
            {actorName(m, p.actor)} can{' '}
            <span className="font-medium">{short(p.function).split('.').pop()}</span>: {p.effect}
          </span>
        ),
        subtitle: `At worst: ${p.worst_case}${p.timelock ? ` · timelock ${p.timelock}` : ''}`,
        trailing: <ClaimStatus status={p.status} />,
      }));
      empty = 'No privileged functions in the model.';
      break;
    case 'trust':
      rows = (m?.trust_assumptions ?? []).map((t) => ({
        key: t.claim_id,
        title: t.text,
        trailing: <ClaimStatus status={t.status} />,
      }));
      empty = 'No trust assumptions recorded.';
      break;
    case 'dependencies':
      rows = (m?.external_dependencies ?? []).map((d) => ({
        key: d.id,
        title: d.name,
        subtitle: `${d.kind}${d.failure_modes.length ? ` · ${d.failure_modes.join('; ')}` : ''}`,
        trailing: <ClaimStatus status={d.status} />,
      }));
      empty = 'No external dependencies recorded.';
      break;
    case 'accounting':
      rows = (m?.accounting ?? []).map((a) => ({
        key: a.id,
        title: a.name,
        subtitle: a.equation,
        trailing: <ClaimStatus status={a.status} />,
      }));
      empty = 'No accounting equations recorded.';
      break;
    case 'invariants':
      rows = ctx.invariants.map((inv) => {
        const t = inv.test ? TEST[inv.test.status] : null;
        return {
          key: inv.id,
          title: inv.statement,
          subtitle: (
            <span className="inline-flex flex-wrap items-center gap-x-2">
              <span>
                {inv.id} · {inv.kind} · {INV_STATUS[inv.status]}
              </span>
              {inv.verification?.status === 'contested' && (
                <span className="inline-flex items-center gap-1.5">
                  · <Dot color={CLAIM.contested.color} /> Contested
                </span>
              )}
              {inv.test && t && (
                <span className="inline-flex items-center gap-1.5">
                  · <Dot color={t.color} /> {inv.test.tool} {t.label}
                </span>
              )}
              {inv.issue_id && <span>· {inv.issue_id}</span>}
            </span>
          ),
          actions:
            inv.status === 'proposed' ? (
              <span className="flex shrink-0 gap-1">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={(e) => {
                    e.stopPropagation();
                    onInvariant(inv, 'accepted');
                  }}
                >
                  Accept
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={(e) => {
                    e.stopPropagation();
                    onInvariant(inv, 'rejected');
                  }}
                >
                  Reject
                </Button>
              </span>
            ) : undefined,
        };
      });
      empty = 'No invariants yet. /init-audit proposes them from the model.';
      break;
    case 'spec':
      rows = (ctx.spec ?? []).map((s) => ({
        key: s.id,
        title: s.spec_text,
        subtitle: `${s.id} · ${s.source.replace('_', ' ')}`,
        trailing: (
          <span className="inline-flex items-center gap-1.5 text-caption text-text-tertiary">
            <Dot color={SPEC[s.status]?.color ?? 'var(--neutral)'} />
            {SPEC[s.status]?.label ?? s.status}
          </span>
        ),
      }));
      empty = 'No spec conformance checks yet.';
      break;
  }

  return (
    <ScrollArea>
      <div key={id} data-tts-root className="rise-in mx-auto max-w-[780px] px-8 pb-16 pt-8">
        {eyebrow && (
          <p data-tts-skip className="text-caption text-text-tertiary">
            {eyebrow}
          </p>
        )}
        <h2 className="mt-0.5 text-title font-semibold text-text-primary">{SECTION_LABEL[id]}</h2>
        {lead && (
          <p className="mt-2 text-body text-text-secondary">
            <GuideText text={lead} chapter={chapter} inline />
          </p>
        )}
        <p className="mt-1 text-body text-text-tertiary">{SECTION_HINT[id]}</p>
        {id === 'overview' ? (
          <MarkdownRenderer content={overview} className="mt-6" />
        ) : rows.length === 0 ? (
          <p className="mt-8 text-body text-text-tertiary">{empty}</p>
        ) : (
          <div className="stagger -mx-2 mt-6">
            {rows.map((r) => (
              <div
                key={r.key}
                role="button"
                tabIndex={0}
                onClick={() => onSelect(r.key)}
                onKeyDown={(e) => e.key === 'Enter' && onSelect(r.key)}
                className={cn(
                  'flex cursor-pointer items-start gap-4 rounded-md px-2 py-2.5',
                  selected === r.key ? 'bg-accent-subtle' : 'hover:bg-surface-1',
                )}
              >
                <div className="min-w-0 flex-1">
                  <div
                    className={cn(
                      'text-body',
                      selected === r.key ? 'text-accent' : 'text-text-primary',
                    )}
                  >
                    {r.title}
                  </div>
                  {r.subtitle && (
                    <div className="mt-0.5 text-caption text-text-tertiary">{r.subtitle}</div>
                  )}
                </div>
                {selected !== r.key && r.actions}
                {r.trailing && (
                  <div data-tts-skip className="shrink-0 pt-0.5">
                    {r.trailing}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </ScrollArea>
  );
}

function actorName(m: ProtocolModel | null, id: string): string {
  return m?.actors.find((a) => a.id === id)?.name ?? id;
}

function resolveFn(ref: string, fns: Record<string, FnInfo>): FnInfo | null {
  if (fns[ref]) return fns[ref];
  if (ref.includes('.') && !ref.includes('(')) {
    const [contract, name] = ref.split('.');
    return Object.values(fns).find((f) => f.contract === contract && f.name === name) ?? null;
  }
  return null;
}

// ─── Inspectors ─────────────────────────────────────────────────────

function EvidenceList({ evidence }: { evidence?: Evidence[] }) {
  if (!evidence?.length) return null;
  return (
    <InspectorSection label="Evidence">
      <div className="flex flex-col items-start gap-1">
        {evidence.map((e, i) => (
          <CodeReference key={i} file={e.file} lineStart={e.line_start} lineEnd={e.line_end} />
        ))}
      </div>
    </InspectorSection>
  );
}

function FnLinks({ ids, ctx, label }: { ids: string[]; ctx: Ctx; label: string }) {
  if (!ids.length) return null;
  return (
    <InspectorSection label={label}>
      {ids.map((id) => {
        const st = ctx.states[id] as ReviewState | undefined;
        return (
          <Link
            key={id}
            href={`/review?fn=${encodeURIComponent(id)}`}
            className="-mx-1.5 flex items-center gap-2 rounded-md px-1.5 py-1 text-body text-text-primary hover:bg-surface-2"
          >
            {st ? <StateGlyph state={st} className="h-3 w-3" /> : <span className="h-3 w-3" />}
            <span className="truncate">{short(id)}</span>
          </Link>
        );
      })}
    </InspectorSection>
  );
}

function CardLinks({ ids, ctx }: { ids: string[]; ctx: Ctx }) {
  if (!ids.length) return null;
  return (
    <InspectorSection label="Cards">
      {ids.map((id) => {
        const c = ctx.cards[id];
        return (
          <Link
            key={id}
            href={`/issues?card=${encodeURIComponent(id)}`}
            className="-mx-1.5 flex items-center gap-2 rounded-md px-1.5 py-1 text-body text-text-primary hover:bg-surface-2"
          >
            {c && <SeverityDot severity={c.severity} label={false} />}
            <span className="min-w-0 flex-1 truncate">{c?.title ?? id}</span>
            <span className="shrink-0 text-caption text-text-tertiary">{id}</span>
          </Link>
        );
      })}
    </InspectorSection>
  );
}

function FunctionBody({ fn, ctx }: { fn: FnInfo; ctx: Ctx }) {
  const st = (ctx.states[fn.id] as ReviewState | undefined) ?? null;
  const m = ctx.model;
  const privileges = (m?.privileges ?? []).filter((p) => p.function === fn.id);
  const actors = (m?.actors ?? []).filter((a) => a.powers.includes(fn.id));
  const assets = (m?.assets ?? []).filter((a) => a.moved_by.includes(fn.id));
  const invs = ctx.invariants.filter((i) => i.scope.functions.includes(fn.id));
  return (
    <>
      <InspectorSection label="Code">
        <CodeReference file={fn.file} lineStart={fn.line_start} lineEnd={fn.line_end} />
        <p className="mt-1.5 text-caption text-text-tertiary">
          {fn.callers} caller{fn.callers === 1 ? '' : 's'} · {fn.callees} callee
          {fn.callees === 1 ? '' : 's'}
          {fn.is_entry_point ? ' · entry point' : ''}
        </p>
      </InspectorSection>
      {st && (
        <InspectorSection label="Review">
          <p className="flex items-center gap-2 text-body text-text-primary">
            <StateGlyph state={st} /> {STATE_LABEL[st]}
          </p>
        </InspectorSection>
      )}
      {(privileges.length > 0 || actors.length > 0 || assets.length > 0) && (
        <InspectorSection label="In the model">
          <ul className="space-y-1 text-body text-text-secondary">
            {actors.map((a) => (
              <li key={a.id}>Only {a.name} can call it.</li>
            ))}
            {privileges.map((p, i) => (
              <li key={i}>
                {p.effect}. At worst: {p.worst_case}.
              </li>
            ))}
            {assets.map((a) => (
              <li key={a.id}>Moves {a.name}.</li>
            ))}
          </ul>
        </InspectorSection>
      )}
      {invs.length > 0 && (
        <InspectorSection label="Invariants">
          {invs.map((i) => (
            <p key={i.id} className="text-body text-text-secondary">
              {i.statement} <span className="text-caption text-text-tertiary">{i.id}</span>
            </p>
          ))}
        </InspectorSection>
      )}
      <CardLinks ids={ctx.cardsByFn[fn.id] ?? []} ctx={ctx} />
    </>
  );
}

function ReviewButton({ fnId }: { fnId: string }) {
  return (
    <Link
      href={`/review?fn=${encodeURIComponent(fnId)}`}
      className="inline-flex h-8 items-center rounded-md border border-border-default bg-surface-0 px-3 text-body font-medium text-text-primary shadow-sm hover:bg-surface-2"
    >
      Open in Review
    </Link>
  );
}

function EntityInspector({
  sel,
  ctx,
  onClose,
  onOpenSection,
}: {
  sel: CanvasSelection;
  ctx: Ctx;
  onClose: () => void;
  onOpenSection: (id: SectionId, item: string) => void;
}) {
  const ref = sel.ref ?? sel.node ?? '';
  const fn = resolveFn(ref, ctx.fns);
  if (fn) {
    return (
      <Inspector
        eyebrow={`Function · ${fn.contract}${sel.changed ? ' · changed' : ''}`}
        title={fn.name}
        subtitle={<span className="font-mono">{fn.signature}</span>}
        onClose={onClose}
        actions={<ReviewButton fnId={fn.id} />}
      >
        <FunctionBody fn={fn} ctx={ctx} />
      </Inspector>
    );
  }
  const contract = ctx.contracts[ref];
  if (contract) {
    return (
      <Inspector
        eyebrow={`Contract · ${contract.kind}`}
        title={contract.name}
        onClose={onClose}
        actions={
          <Link
            href={`/review?contract=${encodeURIComponent(contract.name)}`}
            className="inline-flex h-8 items-center rounded-md border border-border-default bg-surface-0 px-3 text-body font-medium text-text-primary shadow-sm hover:bg-surface-2"
          >
            Open in Review
          </Link>
        }
      >
        <InspectorSection label="Code">
          <CodeReference
            file={contract.file}
            lineStart={contract.line_start}
            lineEnd={contract.line_end}
          />
          <p className="mt-1.5 text-caption text-text-tertiary">
            {contract.functions} functions · {contract.entry_points} entry points
          </p>
        </InspectorSection>
      </Inspector>
    );
  }
  const m = ctx.model;
  const actor = m?.actors.find((a) => a.id === ref);
  if (actor) return <ItemInspector section="actors" item={actor.id} ctx={ctx} onClose={onClose} />;
  const asset = m?.assets.find((a) => a.id === ref);
  if (asset) return <ItemInspector section="assets" item={asset.id} ctx={ctx} onClose={onClose} />;
  const dep = m?.external_dependencies.find((d) => d.id === ref);
  if (dep)
    return <ItemInspector section="dependencies" item={dep.id} ctx={ctx} onClose={onClose} />;
  const acc = m?.accounting.find((a) => a.id === ref);
  if (acc) return <ItemInspector section="accounting" item={acc.id} ctx={ctx} onClose={onClose} />;
  const inv = ctx.invariants.find((i) => i.id === ref);
  if (inv) {
    return (
      <Inspector eyebrow="Invariant" title={inv.statement} onClose={onClose}>
        <Button variant="secondary" onClick={() => onOpenSection('invariants', inv.id)}>
          Open in Invariants
        </Button>
      </Inspector>
    );
  }
  return (
    <Inspector
      eyebrow={sel.changed ? 'Diagram node · changed' : 'Diagram node'}
      title={sel.label || ref}
      onClose={onClose}
    >
      <p className="border-t border-border-subtle pt-3 text-body text-text-tertiary">
        This node isn’t linked to code or the model.
      </p>
    </Inspector>
  );
}

function ItemInspector({
  section,
  item,
  ctx,
  onClose,
  onInvariant,
}: {
  section: SectionId;
  item: string;
  ctx: Ctx;
  onClose: () => void;
  onInvariant?: (inv: Invariant, s: Invariant['status']) => void;
}) {
  const m = ctx.model;
  switch (section) {
    case 'actors': {
      const a = m?.actors.find((x) => x.id === item);
      if (!a) return null;
      return (
        <Inspector
          eyebrow={`Actor · ${a.kind.replace('_', ' ')}`}
          title={a.name}
          subtitle={`${a.trust.replace('_', ' ')}`}
          onClose={onClose}
        >
          {a.description && <p className="pb-4 text-body text-text-secondary">{a.description}</p>}
          <ClaimSection status={a.status} note={a.note} by={a.verified_by} />
          <FnLinks ids={a.powers} ctx={ctx} label="Can call" />
          <EvidenceList evidence={a.evidence} />
        </Inspector>
      );
    }
    case 'assets': {
      const a = m?.assets.find((x) => x.id === item);
      if (!a) return null;
      return (
        <Inspector
          eyebrow={`Asset · ${a.kind}`}
          title={a.name}
          subtitle={a.held_by.length ? `Held by ${a.held_by.join(', ')}` : undefined}
          onClose={onClose}
        >
          {a.description && <p className="pb-4 text-body text-text-secondary">{a.description}</p>}
          <ClaimSection status={a.status} note={a.note} by={a.verified_by} />
          <FnLinks ids={a.moved_by} ctx={ctx} label="Moved by" />
          <EvidenceList evidence={a.evidence} />
        </Inspector>
      );
    }
    case 'privileges': {
      const p = m?.privileges[Number(item)];
      if (!p) return null;
      const fn = ctx.fns[p.function];
      return (
        <Inspector
          eyebrow={`Privilege · ${actorName(m, p.actor)}`}
          title={short(p.function).split('.').pop() ?? p.function}
          subtitle={fn ? <span className="font-mono">{fn.signature}</span> : p.function}
          onClose={onClose}
          actions={fn ? <ReviewButton fnId={fn.id} /> : undefined}
        >
          <InspectorSection label="Effect">
            <p className="text-body text-text-secondary">{p.effect}</p>
          </InspectorSection>
          <InspectorSection label="Worst case">
            <p className="text-body text-text-primary">{p.worst_case}</p>
            {p.timelock && (
              <p className="mt-1 text-caption text-text-tertiary">Timelock {p.timelock}</p>
            )}
          </InspectorSection>
          <ClaimSection status={p.status} note={p.note} by={p.verified_by} />
          <EvidenceList evidence={p.evidence} />
          {fn && <CardLinks ids={ctx.cardsByFn[fn.id] ?? []} ctx={ctx} />}
        </Inspector>
      );
    }
    case 'trust': {
      const t = m?.trust_assumptions.find((x) => x.claim_id === item);
      if (!t) return null;
      return (
        <Inspector eyebrow="Trust assumption" title={t.text} onClose={onClose}>
          <ClaimSection status={t.status} note={t.note} by={t.verified_by} />
          <EvidenceList evidence={t.evidence} />
        </Inspector>
      );
    }
    case 'dependencies': {
      const d = m?.external_dependencies.find((x) => x.id === item);
      if (!d) return null;
      return (
        <Inspector eyebrow={`Dependency · ${d.kind}`} title={d.name} onClose={onClose}>
          {d.failure_modes.length > 0 && (
            <InspectorSection label="How it can fail">
              <ul className="space-y-1 text-body text-text-secondary">
                {d.failure_modes.map((f, i) => (
                  <li key={i}>{f}</li>
                ))}
              </ul>
            </InspectorSection>
          )}
          <ClaimSection status={d.status} note={d.note} by={d.verified_by} />
          <FnLinks ids={d.used_by} ctx={ctx} label="Used by" />
          <EvidenceList evidence={d.evidence} />
        </Inspector>
      );
    }
    case 'accounting': {
      const a = m?.accounting.find((x) => x.id === item);
      if (!a) return null;
      return (
        <Inspector eyebrow="Accounting" title={a.name} subtitle={a.equation} onClose={onClose}>
          <InspectorSection label="Terms">
            <ul className="space-y-2">
              {a.terms.map((t, i) => (
                <li key={i} className="text-body">
                  <div className="text-text-primary">{t.term}</div>
                  <div className="text-caption text-text-tertiary">
                    {t.updated_by
                      .map(
                        (u) =>
                          `${short(u.function).split('.').pop()} ${u.direction === 'increase' ? '↑' : u.direction === 'decrease' ? '↓' : '='}`,
                      )
                      .join(' · ')}
                  </div>
                </li>
              ))}
            </ul>
          </InspectorSection>
          <ClaimSection status={a.status} note={a.note} by={a.verified_by} />
          <EvidenceList evidence={a.evidence} />
        </Inspector>
      );
    }
    case 'invariants': {
      const inv = ctx.invariants.find((x) => x.id === item);
      if (!inv) return null;
      const t = inv.test ? TEST[inv.test.status] : null;
      return (
        <Inspector
          eyebrow={`${inv.id} · ${inv.kind} · ${INV_STATUS[inv.status]}`}
          title={inv.statement}
          subtitle={
            inv.on_chain_enforced
              ? 'Enforced on-chain'
              : 'Not enforced on-chain: it holds only if the code is right'
          }
          onClose={onClose}
          actions={
            onInvariant ? (
              inv.status === 'accepted' ? (
                <Button onClick={() => onInvariant(inv, 'rejected')}>Reject</Button>
              ) : inv.status === 'rejected' ? (
                <Button onClick={() => onInvariant(inv, 'accepted')}>Accept</Button>
              ) : (
                <>
                  <Button variant="primary" onClick={() => onInvariant(inv, 'accepted')}>
                    Accept
                  </Button>
                  <Button variant="ghost" onClick={() => onInvariant(inv, 'rejected')}>
                    Reject
                  </Button>
                </>
              )
            ) : undefined
          }
        >
          {inv.verification && (
            <InspectorSection
              label={
                inv.verification.status === 'contested'
                  ? 'Contested by the skeptic'
                  : 'Verified by the skeptic'
              }
            >
              <p className="flex items-start gap-2 text-body text-text-secondary">
                <Dot color={CLAIM[inv.verification.status].color} className="mt-1.5" />
                <span>
                  {inv.verification.note ??
                    'The code maintains this on every path the skeptic checked.'}
                </span>
              </p>
            </InspectorSection>
          )}
          {inv.rationale && (
            <InspectorSection label="Rationale">
              <p className="text-body text-text-secondary">{inv.rationale}</p>
            </InspectorSection>
          )}
          {inv.test && t && (
            <InspectorSection label="Test">
              <p className="flex items-center gap-2 text-body text-text-primary">
                <Dot color={t.color} /> {inv.test.tool} {t.label}
                {inv.test.property_id && (
                  <span className="text-caption text-text-tertiary">{inv.test.property_id}</span>
                )}
              </p>
              {inv.test.runs !== undefined && (
                <p className="mt-1 text-caption text-text-tertiary">
                  {inv.test.runs.toLocaleString()} runs
                </p>
              )}
              {(inv.test.repro_file || inv.test.file) && (
                <p className="mt-1 truncate font-mono text-caption text-text-secondary">
                  {inv.test.repro_file ?? inv.test.file}
                </p>
              )}
            </InspectorSection>
          )}
          {inv.issue_id && <CardLinks ids={[inv.issue_id]} ctx={ctx} />}
          <FnLinks ids={inv.scope.functions} ctx={ctx} label="Scope" />
          {inv.scope.functions.length === 0 && inv.scope.contracts.length > 0 && (
            <InspectorSection label="Scope">
              <p className="text-body text-text-secondary">{inv.scope.contracts.join(', ')}</p>
            </InspectorSection>
          )}
          <EvidenceList evidence={inv.evidence} />
        </Inspector>
      );
    }
    case 'spec': {
      const s = ctx.spec?.find((x) => x.id === item);
      if (!s) return null;
      return (
        <Inspector
          eyebrow={`${s.id} · ${s.source.replace('_', ' ')}`}
          title={s.spec_text}
          onClose={onClose}
        >
          <InspectorSection label="Verdict">
            <p className="flex items-center gap-2 text-body text-text-primary">
              <Dot color={SPEC[s.status]?.color ?? 'var(--neutral)'} />{' '}
              {SPEC[s.status]?.label ?? s.status}
              {s.confidence && (
                <span className="text-caption text-text-tertiary">{s.confidence} confidence</span>
              )}
            </p>
            {s.finding && (
              <p className="mt-1.5 text-body text-text-secondary">
                <InlineMarkdown>{s.finding}</InlineMarkdown>
              </p>
            )}
          </InspectorSection>
          {s.code_location?.file && (
            <InspectorSection label="Code">
              <CodeReference
                file={s.code_location.file}
                lineStart={s.code_location.line_start}
                lineEnd={s.code_location.line_end}
              />
            </InspectorSection>
          )}
        </Inspector>
      );
    }
  }
  return null;
}

function ClaimSection({ status, note, by }: { status?: string; note?: string; by?: string }) {
  const c = CLAIM[status ?? 'unverified'] ?? CLAIM.unverified;
  return (
    <InspectorSection label="Claim">
      <p className="flex items-center gap-2 text-body text-text-primary">
        <Dot color={c.color} /> {c.label}
        {by && <span className="text-caption text-text-tertiary">by {by}</span>}
      </p>
      {note && <p className="mt-1 text-body text-text-secondary">{note}</p>}
    </InspectorSection>
  );
}
