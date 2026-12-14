'use client';

/**
 * Listen: the page read aloud by the local voice (Kokoro, via /api/tts), sentence by sentence,
 * with each word lit as it is spoken. Highlighting uses the CSS Custom Highlight API, so the
 * DOM React renders is never touched (glossary hovers and links keep working).
 *
 * Continuous: at the end of a page the caller turns to the next one and reading carries on,
 * like an audiobook, until paused or the last page.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Kbd } from '@/components/ui/Kbd';
import {
  IconClose,
  IconPause,
  IconPlay,
  IconSkipBack,
  IconSkipForward,
} from '@/components/ui/Icons';
import { cn } from '@/lib/cn';
import {
  alignWords,
  collectPieces,
  segment,
  wordAt,
  wordRanges,
  type Sentence,
  type Timed,
  type Token,
} from '@/lib/speech';

export type ListenStatus = 'idle' | 'loading' | 'playing' | 'paused';

interface Clip {
  url: string;
  times: Timed[];
}

interface Script {
  sentences: Sentence[];
  nodes: Text[];
  ranges: Map<number, Range[][]>;
}

const SPEEDS = [1, 1.25, 1.5];
const SPEED_KEY = 'hex.listen.speed';
const HL_WORD = 'hex-tts-word';
const HL_SPOKEN = 'hex-tts-spoken';

const highlights = (): HighlightRegistry | null =>
  typeof CSS !== 'undefined' && 'highlights' in CSS ? CSS.highlights : null;

function clearHighlights() {
  highlights()?.delete(HL_WORD);
  highlights()?.delete(HL_SPOKEN);
}

/** The readable root of the page being shown (ChapterView, SectionView, the diagram header). */
const pageRoot = () => document.querySelector<HTMLElement>('main [data-tts-root]');

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

export class VoiceMissing extends Error {
  constructor(
    message: string,
    readonly command?: string,
  ) {
    super(message);
  }
}

export function useListen({
  pageKey,
  onPageEnd,
  onError,
}: {
  /** The page being shown; when it changes while playing, reading continues on the new page. */
  pageKey: string;
  /** The page was heard to its end. Return true when a next page was opened. */
  onPageEnd: () => boolean;
  onError: (e: VoiceMissing | Error) => void;
}) {
  const [status, setStatus] = useState<ListenStatus>('idle');
  const [sentence, setSentence] = useState(0);
  const [total, setTotal] = useState(0);
  const [speed, setSpeedState] = useState(1);

  const audio = useRef<HTMLAudioElement | null>(null);
  const script = useRef<Script | null>(null);
  const clips = useRef(new Map<number, Promise<Clip>>());
  const idx = useRef(0);
  const gen = useRef(0);
  const raf = useRef(0);
  const statusRef = useRef<ListenStatus>('idle');
  const continueOnNextPage = useRef(false);
  const lastWord = useRef(-2);
  const cb = useRef({ onPageEnd, onError });
  cb.current = { onPageEnd, onError };

  const set = (s: ListenStatus) => {
    statusRef.current = s;
    setStatus(s);
  };

  useEffect(() => {
    try {
      const s = Number(localStorage.getItem(SPEED_KEY));
      if (SPEEDS.includes(s)) setSpeedState(s);
    } catch {
      /* private mode */
    }
    const a = new Audio();
    a.preload = 'auto';
    audio.current = a;
    return () => {
      a.pause();
      cancelAnimationFrame(raf.current);
      clearHighlights();
    };
  }, []);

  const resetClips = () => {
    for (const p of clips.current.values())
      void p.then((c) => URL.revokeObjectURL(c.url)).catch(() => {});
    clips.current.clear();
  };

  const loadScript = (): Script | null => {
    const root = pageRoot();
    if (!root) return null;
    const { nodes, pieces } = collectPieces(root);
    const sentences = segment(pieces);
    script.current = { sentences, nodes, ranges: new Map() };
    resetClips();
    setTotal(sentences.length);
    return script.current;
  };

  const rangesOf = (i: number): Range[][] => {
    const s = script.current!;
    let r = s.ranges.get(i);
    if (!r) {
      r = s.sentences[i].words.map((w) => wordRanges(w, s.nodes));
      s.ranges.set(i, r);
    }
    return r;
  };

  const fetchClip = (i: number): Promise<Clip> => {
    const have = clips.current.get(i);
    if (have) return have;
    const s = script.current!.sentences[i];
    const p = (async () => {
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: s.say, speed: 1 }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        audio?: string;
        tokens?: Token[];
        message?: string;
        command?: string;
        error?: string;
      };
      if (!res.ok || !data.audio)
        throw new VoiceMissing(
          data.message ?? data.error ?? 'The local voice failed.',
          data.command,
        );
      const bytes = Uint8Array.from(atob(data.audio), (c) => c.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
      return { url, times: alignWords(s.words, data.tokens ?? []) };
    })();
    clips.current.set(i, p);
    p.catch(() => clips.current.delete(i));
    return p;
  };

  /** Keep the spoken word in the middle band of its scroll pane. */
  const keepInView = (range: Range) => {
    const root = pageRoot();
    let pane: HTMLElement | null = root;
    while (
      pane &&
      !(
        pane.scrollHeight > pane.clientHeight &&
        /auto|scroll/.test(getComputedStyle(pane).overflowY)
      )
    )
      pane = pane.parentElement;
    if (!pane) return;
    const r = range.getBoundingClientRect();
    const p = pane.getBoundingClientRect();
    if (r.top >= p.top + p.height * 0.15 && r.bottom <= p.top + p.height * 0.75) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    pane.scrollBy({ top: r.top - (p.top + p.height * 0.35), behavior: reduce ? 'auto' : 'smooth' });
  };

  const paint = (times: Timed[]) => {
    const a = audio.current!;
    const w = wordAt(times, a.currentTime);
    if (w !== lastWord.current) {
      lastWord.current = w;
      const reg = highlights();
      const words = rangesOf(idx.current);
      if (reg) {
        reg.set(HL_SPOKEN, new Highlight(...words.slice(0, Math.max(0, w)).flat()));
        if (w >= 0) reg.set(HL_WORD, new Highlight(...words[w]));
        else reg.delete(HL_WORD);
      }
      if (w >= 0 && words[w]?.[0]) keepInView(words[w][0]);
    }
    if (statusRef.current === 'playing') raf.current = requestAnimationFrame(() => paint(times));
  };

  const playFrom = useCallback(async (i: number) => {
    const s = script.current;
    if (!s || i < 0 || i >= s.sentences.length) return;
    const my = ++gen.current;
    idx.current = i;
    setSentence(i);
    lastWord.current = -2;
    cancelAnimationFrame(raf.current);
    const a = audio.current!;
    a.pause();
    set('loading');
    let clip: Clip;
    try {
      clip = await fetchClip(i);
    } catch (e) {
      if (my !== gen.current) return;
      set('idle');
      clearHighlights();
      cb.current.onError(e as Error);
      return;
    }
    if (my !== gen.current) return;
    a.src = clip.url;
    a.playbackRate = speedRef.current;
    a.onended = () => {
      if (my !== gen.current) return;
      if (idx.current + 1 < s.sentences.length) void playFrom(idx.current + 1);
      else pageEnded();
    };
    try {
      await a.play();
    } catch {
      set('paused'); // autoplay refused: the reader presses play
      return;
    }
    set('playing');
    raf.current = requestAnimationFrame(() => paint(clip.times));
    // Read ahead so the next sentences start without a gap.
    for (const k of [i + 1, i + 2]) if (k < s.sentences.length) void fetchClip(k).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const speedRef = useRef(speed);
  speedRef.current = speed;

  const pageEnded = () => {
    cancelAnimationFrame(raf.current);
    clearHighlights();
    continueOnNextPage.current = cb.current.onPageEnd();
    if (!continueOnNextPage.current) set('idle');
    else set('loading');
  };

  const start = useCallback(async () => {
    await nextFrame();
    const s = loadScript();
    if (!s || s.sentences.length === 0) {
      // Nothing to read on this page: treat it as heard and move on.
      if (s) pageEnded();
      return;
    }
    void playFrom(0);
  }, [playFrom]); // eslint-disable-line react-hooks/exhaustive-deps

  // A new page while listening (turned by us or by the reader): read it from the top.
  useEffect(() => {
    if (statusRef.current === 'idle' && !continueOnNextPage.current) {
      script.current = null;
      return;
    }
    if (statusRef.current === 'paused') {
      // Turning the page while paused ends the session rather than reading the new page.
      stop();
      return;
    }
    continueOnNextPage.current = false;
    gen.current++;
    audio.current?.pause();
    cancelAnimationFrame(raf.current);
    clearHighlights();
    // Let the new page render (and its fonts settle) before reading it.
    const t = setTimeout(() => void start(), 250);
    return () => clearTimeout(t);
  }, [pageKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const stop = useCallback(() => {
    gen.current++;
    continueOnNextPage.current = false;
    audio.current?.pause();
    cancelAnimationFrame(raf.current);
    clearHighlights();
    set('idle');
  }, []);

  const toggle = useCallback(() => {
    const a = audio.current;
    if (!a) return;
    if (statusRef.current === 'idle') void start();
    else if (statusRef.current === 'playing') {
      a.pause();
      cancelAnimationFrame(raf.current);
      set('paused');
    } else if (statusRef.current === 'paused') {
      if (!a.src) void playFrom(idx.current);
      else
        void a.play().then(async () => {
          set('playing');
          const clip = await clips.current.get(idx.current);
          if (clip) raf.current = requestAnimationFrame(() => paint(clip.times));
        });
    }
  }, [start, playFrom]); // eslint-disable-line react-hooks/exhaustive-deps

  const step = useCallback(
    (d: number) => {
      if (statusRef.current === 'idle' || !script.current) return;
      const n = Math.min(script.current.sentences.length - 1, Math.max(0, idx.current + d));
      void playFrom(n);
    },
    [playFrom],
  );

  const setSpeed = useCallback((s: number) => {
    setSpeedState(s);
    if (audio.current) audio.current.playbackRate = s;
    try {
      localStorage.setItem(SPEED_KEY, String(s));
    } catch {
      /* ignore */
    }
  }, []);

  // While listening, clicking a sentence jumps there.
  useEffect(() => {
    if (status === 'idle') return;
    const root = pageRoot();
    if (!root) return;
    const onClick = (e: MouseEvent) => {
      const s = script.current;
      if (!s || (e.target as Element).closest('a, button, dfn, [role="button"], input, textarea'))
        return;
      const doc = document as Document & {
        caretPositionFromPoint?: (
          x: number,
          y: number,
        ) => { offsetNode: Node; offset: number } | null;
      };
      const pos = doc.caretPositionFromPoint?.(e.clientX, e.clientY);
      const r = pos ? null : document.caretRangeFromPoint?.(e.clientX, e.clientY);
      const node = pos?.offsetNode ?? r?.startContainer;
      const offset = pos?.offset ?? r?.startOffset ?? 0;
      if (!node) return;
      for (let i = 0; i < s.sentences.length; i++)
        for (const word of rangesOf(i))
          for (const range of word) if (range.isPointInRange(node, offset)) return void playFrom(i);
    };
    root.addEventListener('click', onClick);
    return () => root.removeEventListener('click', onClick);
  }, [status, pageKey, playFrom]); // eslint-disable-line react-hooks/exhaustive-deps

  return { status, sentence, total, speed, toggle, stop, step, setSpeed };
}

export type Listen = ReturnType<typeof useListen>;

/** The small floating control bar shown while listening. */
export function ListenBar({ listen, raised }: { listen: Listen; raised?: boolean }) {
  if (listen.status === 'idle') return null;
  const nextSpeed = SPEEDS[(SPEEDS.indexOf(listen.speed) + 1) % SPEEDS.length];
  const btn =
    'flex h-7 w-7 items-center justify-center rounded-full text-text-secondary hover:bg-surface-2 hover:text-text-primary';
  return (
    <div
      data-tts-skip
      className={cn(
        'fade-in absolute left-1/2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-full border border-border-default bg-surface-1 px-2 py-1 shadow-sm',
        raised ? 'bottom-16' : 'bottom-4',
      )}
    >
      <button
        type="button"
        className={btn}
        onClick={() => listen.step(-1)}
        aria-label="Previous sentence"
        title="Previous sentence ([)"
      >
        <IconSkipBack className="h-4 w-4" />
      </button>
      <button
        type="button"
        className={btn}
        onClick={listen.toggle}
        aria-label={listen.status === 'playing' ? 'Pause' : 'Play'}
        title={listen.status === 'playing' ? 'Pause (l)' : 'Play (l)'}
      >
        {listen.status === 'playing' ? (
          <IconPause className="h-4 w-4" />
        ) : (
          <IconPlay className="h-4 w-4" />
        )}
      </button>
      <button
        type="button"
        className={btn}
        onClick={() => listen.step(1)}
        aria-label="Next sentence"
        title="Next sentence (])"
      >
        <IconSkipForward className="h-4 w-4" />
      </button>
      <span className="px-2 text-caption tabular-nums text-text-tertiary">
        {listen.status === 'loading' && listen.total === 0
          ? 'Loading the voice…'
          : `Sentence ${Math.min(listen.sentence + 1, listen.total)} of ${listen.total}`}
      </span>
      <button
        type="button"
        onClick={() => listen.setSpeed(nextSpeed)}
        className="h-7 rounded-full px-2 text-caption tabular-nums text-text-secondary hover:bg-surface-2 hover:text-text-primary"
        title="Reading speed"
      >
        {listen.speed}×
      </button>
      <button
        type="button"
        className={btn}
        onClick={listen.stop}
        aria-label="Stop listening"
        title="Stop (Esc)"
      >
        <IconClose className="h-3.5 w-3.5" />
      </button>
      <span className="hidden items-center gap-1 pl-1 pr-1 text-caption text-text-tertiary lg:flex">
        <Kbd>l</Kbd>
      </span>
    </div>
  );
}
