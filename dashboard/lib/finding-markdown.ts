import type { BoardIssue } from '@/lib/types';

/**
 * Single source of truth for the finding markdown format used by the board's
 * "Copy as HackMD" button.
 */
export interface FormatContext {
  /** config.json settings.report.repository_url, if set */
  repositoryUrl?: string;
  /** config.json settings.report.initial_commit, if set */
  commit?: string;
}

function fileLink(file: string, ctx: FormatContext): string {
  if (ctx.repositoryUrl && ctx.commit) {
    const base = ctx.repositoryUrl.replace(/\/+$/, '');
    return `[\`${file}\`](${base}/blob/${ctx.commit}/${file})`;
  }
  // Empty link target: the auditor fills it in.
  return `[\`${file}\`]()`;
}

/**
 * Normalize a finding description to flat prose. The finding template expects a
 * flat Description (see the Kamil gist) — markdown headings inside it collide
 * with the finding's own `## [Severity] Title` heading and render as spurious
 * sections. Code blocks are allowed, so anything inside a fence is passed
 * through verbatim; outside a fence we demote ATX headings to bold and drop
 * standalone horizontal rules (which would otherwise clash with the trailing
 * `---` separator). Idempotent.
 */
export function flattenDescription(desc: string): string {
  if (!desc) return desc;
  let inFence = false;
  let fenceMarker = '';
  return desc
    .split('\n')
    .map((line) => {
      const fence = line.match(/^\s*(```+|~~~+)/);
      if (fence) {
        if (!inFence) {
          inFence = true;
          fenceMarker = fence[1][0];
        } else if (fence[1][0] === fenceMarker) {
          inFence = false;
          fenceMarker = '';
        }
        return line;
      }
      if (inFence) return line;
      const heading = line.match(/^\s*#{1,6}\s+(.*\S)\s*$/);
      if (heading) return `**${heading[1]}**`;
      if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) return '';
      return line;
    })
    .join('\n');
}

/** The five-field body. */
function bodyFields(issue: BoardIssue, ctx: FormatContext): string {
  const seen = new Set<string>();
  const files = issue.code_locations
    .map((l) => l.file)
    .filter((f) => f && !seen.has(f) && seen.add(f))
    .map((f) => fileLink(f, ctx))
    .join(', ');
  const status = issue.resolution || 'Unresolved';
  const update = issue.update_from_client ?? '';
  return [
    `**File(s)**: ${files}`,
    ``,
    `**Description**: ${flattenDescription(issue.description)}`,
    ``,
    `**Recommendation(s)**: ${issue.recommendation}`,
    ``,
    `**Status**: ${status}`,
    ``,
    `**Update from the client**: ${update}`,
  ].join('\n');
}

/**
 * HackMD-style: leading `## [Severity] Title` heading, the body, then a `---`
 * separator so consecutive findings pasted into one HackMD doc are delimited.
 */
export function findingToHackmd(issue: BoardIssue, ctx: FormatContext = {}): string {
  return `## [${issue.severity}] ${issue.title}\n\n${bodyFields(issue, ctx)}\n\n---\n`;
}
