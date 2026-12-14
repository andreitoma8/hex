'use client';

/**
 * Which Model pages this viewer has read, per project, in localStorage (a per-viewer
 * convenience like pane widths, not audit state). Looking around never marks a page: it is
 * read when Listen reads it to the end, or when the reader moves on from it (Continue, Next,
 * j) after it has been open long enough to read (`readFloorMs` in lib/guide.ts).
 */
import { useCallback, useEffect, useState } from 'react';

// v2: progress kept before this rule also counted pages that were only browsed.
const readKey = (project: string) => `hex.model.read.v2.${project}`;
const lastKey = (project: string) => `hex.model.last.${project}`;

export function useReadPages(project: string): {
  read: Set<string>;
  /** False until localStorage has been read (first client render). */
  ready: boolean;
  last: string | null;
  markRead: (key: string) => void;
  markVisited: (key: string) => void;
} {
  const [read, setRead] = useState<Set<string>>(() => new Set());
  const [last, setLast] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(readKey(project)) ?? '[]') as unknown;
      setRead(new Set(Array.isArray(raw) ? raw.filter((k) => typeof k === 'string') : []));
      setLast(localStorage.getItem(lastKey(project)));
    } catch {
      /* private mode or bad JSON: start fresh */
    }
    setReady(true);
  }, [project]);

  const markRead = useCallback(
    (key: string) =>
      setRead((prev) => {
        if (prev.has(key)) return prev;
        const next = new Set(prev).add(key);
        try {
          localStorage.setItem(readKey(project), JSON.stringify([...next]));
        } catch {
          /* ignore */
        }
        return next;
      }),
    [project],
  );

  const markVisited = useCallback(
    (key: string) => {
      setLast(key);
      try {
        localStorage.setItem(lastKey(project), key);
      } catch {
        /* ignore */
      }
    },
    [project],
  );

  return { read, ready, last, markRead, markVisited };
}
