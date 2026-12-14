'use client';

/**
 * A chapter's own page: the plain-English words for one level of depth, the chapter's
 * aids (worked example, contested claims), the new words it introduces, and its pages.
 * One action: Continue.
 */
import Link from 'next/link';
import { useState } from 'react';
import { ScrollArea } from '@/components/ui/SplitView';
import { Button } from '@/components/ui/Button';
import { Kbd } from '@/components/ui/Kbd';
import { Dot } from '@/components/ui/SeverityDot';
import { GuideText, useGlossary } from '@/components/GuideText';
import { InlineMarkdown } from '@/components/MarkdownRenderer';
import { setFocus } from '@/lib/focus';
import { cn } from '@/lib/cn';
import { termsIn, termsUpTo, type Contested, type TocChapter, type View } from '@/lib/guide';
import type { Guide } from '@/lib/types';
import type { FnInfo } from './ModelClient';

export function ChapterView({
  chapter,
  total,
  guide,
  summary,
  contested,
  fns,
  read,
  leadOf,
  next,
  onOpen,
  onContinue,
}: {
  chapter: TocChapter;
  total: number;
  guide: Guide | null;
  summary: string;
  contested: Contested[];
  fns: Record<string, FnInfo>;
  read: Set<string>;
  leadOf: (key: string) => string | undefined;
  next: { title: string; view: View } | null;
  onOpen: (v: View, item?: string | null) => void;
  /** Continue: move on, counting this chapter as read if there was time to read it. */
  onContinue: () => void;
}) {
  const body = guide?.chapters[chapter.id]?.body?.trim() ?? '';
  const words = (guide?.glossary ?? []).filter((g) => g.chapter === chapter.id);
  const pitch = chapter.id === 'plain' ? guide?.pitch?.trim() || '' : '';
  // One underline per term per page: the body skips what the pitch already defined.
  const glossary = useGlossary();
  const defined = pitch ? termsIn(pitch, termsUpTo(glossary, chapter.id)) : [];
  return (
    <ScrollArea>
      <article
        key={chapter.id}
        data-tts-root
        className="rise-in mx-auto max-w-[760px] px-8 pb-20 pt-14"
      >
        <p data-tts-skip className="text-caption text-text-tertiary">
          Chapter {chapter.number} of {total}
        </p>
        <h2 className="mt-1 text-display text-text-primary">{chapter.title}</h2>
        <p className="mt-2 text-heading font-normal text-text-secondary">{chapter.question}</p>

        {pitch && (
          <p className="mt-10 text-title font-medium leading-snug text-text-primary">
            <GuideText text={pitch} chapter={chapter.id} inline />
          </p>
        )}
        {body ? (
          <GuideText
            text={body}
            chapter={chapter.id}
            skip={defined}
            className={pitch ? 'mt-6' : 'mt-10'}
          />
        ) : chapter.id === 'plain' && !pitch && summary ? (
          <p className="mt-10 text-body leading-relaxed text-text-secondary">
            <InlineMarkdown>{summary}</InlineMarkdown>
          </p>
        ) : null}
        {!guide && (
          <p className="mt-6 text-body text-text-tertiary">
            Plain-English chapters are written by{' '}
            <code className="rounded-md bg-surface-2 px-1.5 py-0.5 font-mono text-caption text-text-primary">
              /explain-protocol
            </code>
            .
          </p>
        )}

        {chapter.id === 'normal' && guide?.example && (
          <WorkedExample example={guide.example} fns={fns} />
        )}
        {chapter.id === 'risks' && contested.length > 0 && (
          <ContestedList items={contested} onOpen={onOpen} />
        )}

        {words.length > 0 && (
          <section className="mt-12">
            <h3 className="text-caption font-medium text-text-tertiary">New words</h3>
            <dl className="mt-2 divide-y divide-border-subtle border-y border-border-subtle">
              {words.map((w) => (
                <div key={w.term} className="grid grid-cols-[160px_1fr] gap-x-6 py-2.5">
                  <dt className="text-body font-medium text-text-primary">{w.term}</dt>
                  <dd className="text-body text-text-secondary">
                    {w.plain}
                    {w.code && (
                      <span className="mt-0.5 block font-mono text-caption text-text-tertiary">
                        {w.code}
                      </span>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        )}

        {chapter.pages.length > 0 && (
          <section data-tts-skip className="mt-12">
            <h3 className="text-caption font-medium text-text-tertiary">In this chapter</h3>
            <ul className="-mx-2 mt-2">
              {chapter.pages.map((p) => {
                const lead = leadOf(p.key);
                return (
                  <li key={p.key}>
                    <button
                      type="button"
                      onClick={() => onOpen(p.view)}
                      className="flex w-full items-start gap-3 rounded-md px-2 py-2 text-left hover:bg-surface-2"
                    >
                      <ReadDot read={read.has(p.key)} className="mt-[7px]" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-body text-text-primary">{p.title}</span>
                        {lead && (
                          <span className="line-clamp-2 block text-caption text-text-tertiary">
                            <InlineMarkdown>{lead}</InlineMarkdown>
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        <div
          data-tts-skip
          className="mt-12 flex items-center gap-4 border-t border-border-subtle pt-6"
        >
          <Button variant="primary" onClick={onContinue}>
            {next ? `Continue: ${next.title}` : 'Finish reading'}
          </Button>
          <span className="flex items-center gap-1.5 text-caption text-text-tertiary">
            <Kbd>j</Kbd> <Kbd>k</Kbd> next and previous page
          </span>
        </div>
      </article>
    </ScrollArea>
  );
}

/** Unread: a hollow ring. Read: a filled dot. Quiet either way. */
export function ReadDot({ read, className }: { read: boolean; className?: string }) {
  return (
    <span
      aria-label={read ? 'Read' : 'Not read yet'}
      className={cn(
        'inline-block h-1.5 w-1.5 shrink-0 rounded-full border',
        read ? 'border-text-tertiary bg-text-tertiary' : 'border-text-tertiary bg-transparent',
        className,
      )}
    />
  );
}

function WorkedExample({
  example,
  fns,
}: {
  example: NonNullable<Guide['example']>;
  fns: Record<string, FnInfo>;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  const select = (i: number) => {
    setSelected(i);
    const st = example.steps[i];
    const fn = st.ref ? fns[st.ref] : undefined;
    if (st.ref)
      setFocus({
        ref: fn?.id ?? st.ref,
        kind: 'function',
        label: `Worked example step ${i + 1}: ${st.text}`,
        ...(fn ? { file: fn.file, line_start: fn.line_start, line_end: fn.line_end } : {}),
      });
  };
  return (
    <section className="mt-12">
      <h3 className="text-heading font-semibold text-text-primary">{example.title}</h3>
      {example.setup && (
        <p className="mt-1 text-body text-text-secondary">
          <InlineMarkdown>{example.setup}</InlineMarkdown>
        </p>
      )}
      <ol className="-mx-2 mt-4 border-t border-border-subtle">
        {example.steps.map((st, i) => {
          const prev = i > 0 ? example.steps[i - 1].state : {};
          const fn = st.ref ? fns[st.ref] : undefined;
          return (
            <li key={i} className="border-b border-border-subtle">
              <div
                role="button"
                tabIndex={0}
                onClick={() => select(i)}
                onKeyDown={(e) => e.key === 'Enter' && select(i)}
                className={cn(
                  'group flex cursor-pointer items-start gap-4 rounded-md px-2 py-3',
                  selected === i ? 'bg-accent-subtle' : 'hover:bg-surface-1',
                )}
              >
                <span className="w-4 shrink-0 pt-px text-right text-caption tabular-nums text-text-tertiary">
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p
                    className={cn(
                      'text-body',
                      selected === i ? 'text-accent' : 'text-text-primary',
                    )}
                  >
                    <InlineMarkdown>{st.text}</InlineMarkdown>
                  </p>
                  <p
                    data-tts-skip
                    className="mt-1 flex flex-wrap gap-x-2 text-caption tabular-nums"
                  >
                    {example.quantities.map((q, n) => {
                      const v = st.state[q.id];
                      if (v === undefined) return null;
                      const changed = i === 0 || prev[q.id] !== v;
                      return (
                        <span key={q.id} className="whitespace-nowrap">
                          {n > 0 && <span className="pr-2 text-text-tertiary">·</span>}
                          <span className="text-text-tertiary">{q.label} </span>
                          <span className={changed ? 'text-text-primary' : 'text-text-tertiary'}>
                            {v}
                            {q.unit ? ` ${q.unit}` : ''}
                          </span>
                        </span>
                      );
                    })}
                  </p>
                </div>
                {fn && (
                  <Link
                    href={`/review?fn=${encodeURIComponent(fn.id)}`}
                    onClick={(e) => e.stopPropagation()}
                    title="Open in Review"
                    data-tts-skip
                    className="shrink-0 pt-px font-mono text-caption text-text-tertiary opacity-0 hover:text-text-primary group-hover:opacity-100 focus-visible:opacity-100"
                  >
                    {fn.name}
                  </Link>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function ContestedList({
  items,
  onOpen,
}: {
  items: Contested[];
  onOpen: (v: View, item?: string | null) => void;
}) {
  return (
    <section className="mt-12">
      <h3 className="text-caption font-medium text-text-tertiary">
        Where the model and the code disagree
      </h3>
      <p className="mt-1 text-body text-text-secondary">
        The skeptics could not confirm these claims against the code. Each one is a lead.
      </p>
      <ul className="mt-3 divide-y divide-border-subtle border-y border-border-subtle">
        {items.map((c) => (
          <ContestedRow key={c.key} c={c} onOpen={onOpen} />
        ))}
      </ul>
    </section>
  );
}

function ContestedRow({
  c,
  onOpen,
}: {
  c: Contested;
  onOpen: (v: View, item?: string | null) => void;
}) {
  const [more, setMore] = useState(false);
  const open = c.section ? () => onOpen({ kind: 'section', id: c.section! }, c.item) : undefined;
  return (
    <li className="group flex items-start gap-3 py-3">
      <Dot color="var(--high)" className="mt-[7px]" />
      <div className="min-w-0 flex-1">
        <p className="text-body text-text-primary">
          <InlineMarkdown>{c.text}</InlineMarkdown>
        </p>
        {c.note && (
          <p className={cn('mt-1 text-body text-text-secondary', !more && 'line-clamp-3')}>
            <InlineMarkdown>{c.note}</InlineMarkdown>
          </p>
        )}
        <p className="mt-1 flex items-center gap-3 text-caption text-text-tertiary">
          <span>
            {c.kind} · {c.key}
          </span>
          {c.note.length > 220 && (
            <button
              type="button"
              onClick={() => setMore((m) => !m)}
              className="hover:text-text-primary"
            >
              {more ? 'Show less' : 'Show more'}
            </button>
          )}
          {open && (
            <button
              type="button"
              onClick={open}
              className="opacity-0 hover:text-text-primary group-hover:opacity-100 focus-visible:opacity-100"
            >
              Open
            </button>
          )}
        </p>
      </div>
    </li>
  );
}
