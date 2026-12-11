'use client';

/**
 * Guide prose (`.hex/model/guide.json`) with its glossary: the first mention of each term
 * the reader has met by this chapter gets a dotted underline and a quiet hover definition.
 */
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Components } from 'react-markdown';
import { InlineMarkdown, MarkdownRenderer } from './MarkdownRenderer';
import { remarkGlossary, termsUpTo, type GlossaryEntry } from '@/lib/guide';
import type { GuideChapterId } from '@/lib/types';

const GlossaryContext = createContext<GlossaryEntry[]>([]);

/** The glossary in scope (for callers that need to know which terms a text defines). */
export const useGlossary = () => useContext(GlossaryContext);

export function GlossaryProvider({
  glossary,
  children,
}: {
  glossary: GlossaryEntry[];
  children: React.ReactNode;
}) {
  return <GlossaryContext.Provider value={glossary}>{children}</GlossaryContext.Provider>;
}

const HOVER_MS = 450;

function Term({ term, children }: { term: string; children: React.ReactNode }) {
  const glossary = useContext(GlossaryContext);
  const entry = glossary.find((g) => g.term.toLowerCase() === term);
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  if (!entry) return <>{children}</>;
  const show = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(true), HOVER_MS);
  };
  const hide = () => {
    if (timer.current) clearTimeout(timer.current);
    setOpen(false);
  };
  return (
    <span className="relative" onMouseEnter={show} onMouseLeave={hide}>
      <dfn
        tabIndex={0}
        onFocus={() => setOpen(true)}
        onBlur={hide}
        className="cursor-help not-italic underline decoration-text-tertiary decoration-dotted underline-offset-[3px] outline-none focus-visible:rounded-sm focus-visible:ring-1 focus-visible:ring-border-emphasis"
      >
        {children}
      </dfn>
      {open && (
        <span
          role="tooltip"
          className="fade-in absolute left-0 top-full z-30 mt-1.5 block w-max max-w-[340px] rounded-lg border border-border-default bg-surface-1 px-3 py-2.5 text-left font-sans shadow-lg"
        >
          <span className="block text-caption font-medium text-text-primary">{entry.term}</span>
          <span className="mt-0.5 block text-body leading-snug text-text-secondary">
            {entry.plain}
          </span>
          {entry.code && (
            <span className="mt-1.5 block font-mono text-caption text-text-tertiary">
              {entry.code}
            </span>
          )}
        </span>
      )}
    </span>
  );
}

const COMPONENTS: Components = {
  // remarkGlossary emits <dfn data-term="…">; render it as a hover definition.
  dfn: ({ children, ...props }) => (
    <Term term={String((props as Record<string, unknown>)['data-term'] ?? '')}>{children}</Term>
  ),
};

export function GuideText({
  text,
  chapter,
  inline = false,
  skip,
  className,
}: {
  text: string;
  /** Terms introduced up to this chapter get definitions. */
  chapter: GuideChapterId;
  inline?: boolean;
  /** Term keys already defined higher on the page: one underline per term per page. */
  skip?: string[];
  className?: string;
}) {
  const glossary = useContext(GlossaryContext);
  const skipKey = (skip ?? []).join('|');
  const plugins = useMemo(
    () => [
      remarkGlossary(
        termsUpTo(glossary, chapter).filter((g) => !skip?.includes(g.term.toLowerCase())),
      ),
    ],
    [glossary, chapter, skipKey], // eslint-disable-line react-hooks/exhaustive-deps
  );
  return inline ? (
    <InlineMarkdown plugins={plugins} components={COMPONENTS}>
      {text}
    </InlineMarkdown>
  ) : (
    <MarkdownRenderer
      content={text}
      className={className}
      plugins={plugins}
      components={COMPONENTS}
    />
  );
}
