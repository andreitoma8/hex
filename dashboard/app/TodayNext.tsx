'use client';

/**
 * Today's next step depends on how far the reader is through the Model's guided read, which
 * lives in this viewer's browser (lib/read-progress.ts). Until the Model is read, Today's one
 * action is to keep reading it; after that, the riskiest code.
 */
import Link from 'next/link';
import { ProgressRing } from '@/components/ui/ProgressRing';
import { Dot } from '@/components/ui/SeverityDot';
import { IconArrowRight, IconChevron } from '@/components/ui/Icons';
import { modelReadState } from '@/lib/guide';
import { useReadPages } from '@/lib/read-progress';
import { cn } from '@/lib/cn';
import type { ModelPage } from '@/lib/server/model-toc';

const primary =
  'inline-flex h-8 items-center gap-2 rounded-md bg-accent px-3 text-body font-medium text-accent-contrast shadow-sm hover:bg-accent-secondary';

/** The Model block: progress and Continue reading, or one quiet line once it is read. */
export function ModelFirst({ project, pages }: { project: string; pages: ModelPage[] }) {
  const { read, ready } = useReadPages(project);
  if (pages.length === 0) return null;
  const s = modelReadState(pages, read);
  if (s.finished)
    return (
      <Link
        href="/model"
        className={cn(
          'group mt-10 flex items-center gap-3 border-y border-border-subtle py-3 hover:border-border-default',
          !ready && 'opacity-0',
        )}
      >
        <Dot color="var(--success)" />
        <span className="flex-1 text-body text-text-primary">
          Model read{' '}
          <span className="text-text-tertiary">
            · {s.total} pages · open it again to look something up or listen
          </span>
        </span>
        <IconChevron className="h-4 w-4 text-text-tertiary group-hover:text-text-primary" />
      </Link>
    );
  const next = s.next!;
  return (
    <section
      className={cn(
        'rise-in mt-10 flex flex-col items-start gap-6 sm:flex-row sm:items-center sm:gap-8',
        !ready && 'opacity-0',
      )}
    >
      <ProgressRing pct={Math.round((s.done / s.total) * 100)} color="var(--text-secondary)" />
      <div className="min-w-0 flex-1">
        <h2 className="text-heading font-medium text-text-primary">
          {s.done === 0 ? 'Start with the model' : 'Finish reading the model'}
        </h2>
        <p className="mt-1 text-body text-text-secondary">
          Understand the protocol before the code: {s.done} of {s.total} pages read · next:{' '}
          {next.chapter === next.title ? next.title : `${next.chapter} · ${next.title}`}
        </p>
        <Link href={next.href} className={cn(primary, 'mt-4')}>
          {s.done === 0 ? 'Start reading' : `Continue reading: ${next.title}`}
          <IconArrowRight className="h-4 w-4" />
        </Link>
      </div>
    </section>
  );
}

/** Continue with the riskiest code: the primary action once the Model is read, quiet before. */
export function CodeContinue({
  project,
  pages,
  href,
  label,
}: {
  project: string;
  pages: ModelPage[];
  href: string;
  label: string;
}) {
  const { read, ready } = useReadPages(project);
  const modelFirst = pages.length > 0 && !modelReadState(pages, read).finished;
  if (modelFirst)
    return (
      <Link
        href={href}
        className={cn(
          'mt-3 inline-flex items-center gap-1.5 text-caption text-text-tertiary hover:text-text-primary',
          !ready && 'opacity-0',
        )}
      >
        Or skip to the code: {label}
        <IconChevron className="h-3.5 w-3.5" />
      </Link>
    );
  return (
    <Link href={href} className={cn(primary, 'mt-4', !ready && 'opacity-0')}>
      {label}
      <IconArrowRight className="h-4 w-4" />
    </Link>
  );
}
