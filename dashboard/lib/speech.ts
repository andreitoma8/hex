/**
 * Listen: turning a rendered page into sentences the local voice can read, and mapping the
 * voice's per-word timing back onto the words on screen (karaoke highlighting).
 *
 * The core is pure (text pieces in, sentences and timings out) so it can be tested without a
 * browser; `collectPieces` and `wordRanges` are the thin DOM layer on top.
 */

/** One run of page text (a DOM text node), and the block (paragraph, list item…) it sits in. */
export interface Piece {
  text: string;
  block: number;
  /** Inside `<code>`: identifiers here are split into words; prose names are left alone. */
  code?: boolean;
}

/** Where a word sits: one or more slices of pieces (a word can straddle a <dfn> or <code>). */
export interface Span {
  piece: number;
  start: number;
  end: number;
}

export interface Word {
  /** As displayed. */
  text: string;
  /** As spoken (identifiers split into words, symbols named). */
  say: string;
  spans: Span[];
}

export interface Sentence {
  /** What the voice is asked to read. */
  say: string;
  words: Word[];
}

export interface Timed {
  start: number;
  end: number;
}

export interface Token {
  text: string;
  start: number | null;
  end: number | null;
}

// ─── Spoken forms ───────────────────────────────────────────────────

const SAY: Record<string, string> = {
  bps: 'basis points',
  nsloc: 'lines of code',
  sloc: 'lines of code',
  poc: 'P.O.C.',
  pocs: 'P.O.C.s',
  tvl: 'T.V.L.',
};

/**
 * How a displayed word should sound. Code identifiers are the hard case: `depositUnderlying`
 * reads as "deposit underlying", `MAX_AMOUNT` as "max amount", an address as "address". Only
 * code is split; a prose name like DiversiFi is read as written.
 */
export function spokenForm(word: string, code = false): string {
  const w = word.trim();
  if (!w) return '';
  const known = SAY[w.toLowerCase()];
  if (known) return known;
  if (/^0x[0-9a-f]{6,}/i.test(w)) return 'address';
  if (!code && !w.includes('_')) return w;
  let s = w;
  if (s.includes('_')) {
    s = s.replace(/_+/g, ' ').trim();
    if (s === s.toUpperCase()) s = s.toLowerCase();
  }
  const split = s
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();
  // camelCase reads as plain words; PascalCase names and acronyms keep their capitals.
  return /^[a-z]/.test(w) ? split.replace(/\b[A-Z][a-z]+\b/g, (m) => m.toLowerCase()) : split;
}

/** Tidy a sentence for the voice: drop `(...)` argument placeholders and code-only symbols. */
export function cleanForVoice(s: string): string {
  return s
    .replace(/\(\s*(?:\.\.\.|…)?\s*\)/g, '')
    .replace(/[`*_#]/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

// ─── Segmentation ───────────────────────────────────────────────────

const segmenter = (granularity: 'sentence' | 'word') => new Intl.Segmenter('en', { granularity });

/**
 * Pieces → sentences. Sentences never cross blocks, so a heading and the paragraph under it are
 * read as separate sentences. Each word keeps the piece slices it came from.
 */
export function segment(pieces: Piece[]): Sentence[] {
  const out: Sentence[] = [];
  const sentences = segmenter('sentence');
  const words = segmenter('word');
  let i = 0;
  while (i < pieces.length) {
    // One block: its pieces concatenated, with a map back to (piece, offset).
    const block = pieces[i].block;
    let text = '';
    const at: Array<{ piece: number; offset: number }> = [];
    for (; i < pieces.length && pieces[i].block === block; i++) {
      for (let k = 0; k < pieces[i].text.length; k++) at.push({ piece: i, offset: k });
      text += pieces[i].text;
    }
    for (const s of sentences.segment(text)) {
      const sentence: Word[] = [];
      let say = '';
      for (const w of words.segment(s.segment)) {
        const from = s.index + w.index;
        if (!w.isWordLike) {
          say += w.segment;
          continue;
        }
        const spans: Span[] = [];
        let code = false;
        for (let k = from; k < from + w.segment.length; k++) {
          const { piece, offset } = at[k];
          code ||= Boolean(pieces[piece].code);
          const last = spans[spans.length - 1];
          if (last && last.piece === piece && last.end === offset) last.end = offset + 1;
          else spans.push({ piece, start: offset, end: offset + 1 });
        }
        const spoken = spokenForm(w.segment, code);
        sentence.push({ text: w.segment, say: spoken, spans });
        say += spoken;
      }
      const cleaned = cleanForVoice(say);
      if (sentence.length && cleaned) out.push({ say: cleaned, words: sentence });
    }
  }
  return out;
}

// ─── Alignment ──────────────────────────────────────────────────────

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * The voice's tokens → a time for every word. Both sides are reduced to letters and digits and
 * matched character by character (an edit-distance alignment when they differ), so a token that
 * covers two words ("fee-adjusted") or a word read as several tokens still lands right. A word
 * with no timed character takes the time between its neighbours.
 */
export function alignWords(words: Word[], tokens: Token[]): Timed[] {
  // Word side: one char per letter/digit, tagged with its word.
  const wc: number[] = [];
  let wtext = '';
  words.forEach((w, i) => {
    const n = norm(w.say);
    wtext += n;
    for (let k = 0; k < n.length; k++) wc.push(i);
  });
  // Token side: each char gets a time, spread evenly across its token.
  const tt: Array<number | null> = [];
  const te: Array<number | null> = [];
  let ttext = '';
  for (const t of tokens) {
    const n = norm(t.text);
    ttext += n;
    for (let k = 0; k < n.length; k++) {
      if (t.start === null || t.end === null) {
        tt.push(null);
        te.push(null);
      } else {
        const d = (t.end - t.start) / n.length;
        tt.push(t.start + d * k);
        te.push(t.start + d * (k + 1));
      }
    }
  }
  const map = wtext === ttext ? wtext.split('').map((_, k) => k) : alignChars(wtext, ttext);

  const out: Array<Timed | null> = words.map(() => null);
  for (let k = 0; k < wc.length; k++) {
    const j = map[k];
    if (j === -1 || tt[j] === null) continue;
    const i = wc[k];
    const cur = out[i];
    out[i] = cur
      ? { start: Math.min(cur.start, tt[j]!), end: Math.max(cur.end, te[j]!) }
      : { start: tt[j]!, end: te[j]! };
  }
  return fillGaps(out);
}

/** For each char of `a`, the index of its match in `b` (or -1), by minimum edit distance. */
function alignChars(a: string, b: string): number[] {
  const n = a.length;
  const m = b.length;
  const d: Uint16Array[] = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = 0; i <= n; i++) d[i][0] = i;
  for (let j = 0; j <= m; j++) d[0][j] = j;
  for (let i = 1; i <= n; i++)
    for (let j = 1; j <= m; j++)
      d[i][j] = Math.min(
        d[i - 1][j] + 1,
        d[i][j - 1] + 1,
        d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
  const map = new Array<number>(n).fill(-1);
  let i = n;
  let j = m;
  while (i > 0 && j > 0) {
    if (d[i][j] === d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)) {
      map[i - 1] = j - 1;
      i--;
      j--;
    } else if (d[i][j] === d[i - 1][j] + 1) i--;
    else j--;
  }
  return map;
}

function fillGaps(times: Array<Timed | null>): Timed[] {
  const out: Timed[] = [];
  for (let i = 0; i < times.length; i++) {
    const t = times[i];
    if (t) {
      out.push(t);
      continue;
    }
    const prev = out[i - 1]?.end ?? 0;
    let next = prev;
    for (let k = i + 1; k < times.length; k++)
      if (times[k]) {
        next = times[k]!.start;
        break;
      }
    out.push({ start: prev, end: Math.max(prev, next) });
  }
  return out;
}

/** The word being spoken at `t` (the last one that has started), or -1 before the first. */
export function wordAt(times: Timed[], t: number): number {
  let lo = 0;
  let hi = times.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid].start <= t) {
      ans = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return ans;
}

// ─── DOM layer ──────────────────────────────────────────────────────

const SKIP =
  '[data-tts-skip], pre, table, button, kbd, svg, canvas, script, style, [aria-hidden="true"], [hidden], [role="tooltip"]';
const BLOCK = 'p, li, h1, h2, h3, h4, h5, h6, dt, dd, blockquote, figcaption, [data-tts-block]';

/** The readable text nodes under `root`, in reading order, each tagged with its block. */
export function collectPieces(root: Element): { nodes: Text[]; pieces: Piece[] } {
  const nodes: Text[] = [];
  const pieces: Piece[] = [];
  const blocks = new Map<Element, number>();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = n as Text;
    const parent = t.parentElement;
    if (!parent || !t.data.trim()) continue;
    if (parent.closest(SKIP)) continue;
    if (parent.getClientRects().length === 0) continue; // not rendered
    const blockEl = parent.closest(BLOCK) ?? parent;
    if (!root.contains(blockEl) && blockEl !== root) continue;
    if (!blocks.has(blockEl)) blocks.set(blockEl, blocks.size);
    nodes.push(t);
    pieces.push({
      text: t.data,
      block: blocks.get(blockEl)!,
      code: Boolean(parent.closest('code')),
    });
  }
  return { nodes, pieces };
}

/** DOM ranges for a word (one per piece slice it covers). */
export function wordRanges(word: Word, nodes: Text[]): Range[] {
  return word.spans.map((s) => {
    const r = document.createRange();
    r.setStart(nodes[s.piece], s.start);
    r.setEnd(nodes[s.piece], s.end);
    return r;
  });
}
