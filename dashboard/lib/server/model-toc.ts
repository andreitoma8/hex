/**
 * The Model's guided read, as a flat list of pages with their links, for pages other than
 * Model itself (Today sends the reader through it before the code).
 */
import { readJsonFile, readMarkdownFile } from '@/lib/data';
import { readIndex } from '@/lib/server/diagrams';
import { outDir } from '@/lib/server/workspace';
import { readGuide, readInvariants, readProtocolModel } from '../../../src/core/model';
import { assembleToc, hrefOf } from '@/lib/guide';

export interface ModelPage {
  key: string;
  title: string;
  /** The chapter it sits in. */
  chapter: string;
  href: string;
}

export function readModelPages(): ModelPage[] {
  const dir = outDir();
  const { toc } = assembleToc({
    model: readProtocolModel(dir),
    invariants: readInvariants(dir).invariants,
    specCount: readJsonFile<{ items?: unknown[] }>('spec-conformance.json')?.items?.length ?? 0,
    guide: readGuide(dir),
    diagrams: readIndex(),
    hasOverview: Boolean(readMarkdownFile('overview.md')?.trim()),
  });
  return toc.flatMap((c) => [
    { key: c.key, title: c.title, chapter: c.title, href: hrefOf(c.view) },
    ...c.pages.map((p) => ({ key: p.key, title: p.title, chapter: c.title, href: hrefOf(p.view) })),
  ]);
}
