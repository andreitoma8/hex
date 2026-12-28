/**
 * Warns about wording that does not belong in a published finding: how the
 * issue was found or checked, Hex-internal references, and banned formatting.
 * The rules themselves live in
 * src/skills/write-finding/references/finding-standard.md. These are warnings,
 * never errors: a word like "simulate" can be about the protocol itself.
 */
interface LintRule {
  pattern: RegExp;
  message: string;
  /** Also look inside `inline code`, where paths and ids are usually written. */
  inCode?: boolean;
}

const RULES: LintRule[] = [
  {
    pattern: /\bPoCs?\b|\bproofs?[- ]of[- ]concept\b/i,
    message: 'mentions a PoC',
  },
  {
    pattern: /\bhex-pocs\b|(?<![\w/])\.hex\/|\bH-\d{3,}\b/,
    message: 'points to a Hex id or file, which report readers do not have',
    inCode: true,
  },
  {
    pattern:
      /\bsimulat(?:e|ed|es|ing|ions?)\b|\bfuzz(?:ed|er|ing)\b|\btest scenarios?\b|\bin (?:our|a|the) tests?\b|\b(?:our|the) tests? (?:shows?|showed|confirms?|confirmed|demonstrates?|proves?)\b/i,
    message: 'describes testing or a simulation',
  },
  {
    pattern:
      /\bhunter-?bot\b|\bthe hunter\b|\bAudit ?Agent\b|\bai-audit\b|\bAI (?:audit|scan|scanner|agent)s?\b|\bsolidity-auditor\b|\b(?:Echidna|Medusa)\b|(?<![\w/.])\/(?:hunt|fuzz|write-finding|validate-finding|prevalidate|generate-poc|init-audit)\b/i,
    message: 'names a tool or skill used in the audit',
    inCode: true,
  },
  { pattern: /\blines?\s+\d+/i, message: 'cites a line number; show the code instead' },
  { pattern: /[—–]/, message: 'uses an em or en dash' },
  {
    pattern: /^\s*#{1,6}\s+\S|^\s*\*\*[^*\n]{1,40}(?:\*\*\s*:|:\s*\*\*)/m,
    message: 'has a heading or a bold section label',
  },
];

/** Drops fenced code, except `@audit` comments: we wrote those, not the client. */
function withoutFencedCode(text: string): string {
  let fence: string | null = null;
  return text
    .split('\n')
    .filter((line) => {
      const marker = /^\s*(```|~~~)/.exec(line)?.[1];
      if (marker && (fence === null || fence === marker)) {
        fence = fence === null ? marker : null;
        return false;
      }
      return fence === null || line.includes('@audit');
    })
    .join('\n');
}

/** Checks the published text fields present in `fields`; anything else is ignored. */
export function lintFindingText(fields: {
  title?: unknown;
  description?: unknown;
  recommendation?: unknown;
}): string[] {
  const warnings: string[] = [];
  for (const field of ['title', 'description', 'recommendation'] as const) {
    const value = fields[field];
    if (typeof value !== 'string') continue;
    const text = withoutFencedCode(value);
    const prose = text.replace(/`[^`\n]*`/g, '``');
    for (const rule of RULES) {
      const match = rule.pattern.exec(rule.inCode ? text : prose);
      if (match) warnings.push(`${field} ${rule.message}: "${match[0].trim()}"`);
    }
  }
  return warnings;
}
