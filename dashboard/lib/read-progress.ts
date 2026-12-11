'use client';

/**
 * Which Model pages this viewer has read, per project, in localStorage (a per-viewer
 * convenience like pane widths, not audit state). A page counts as read after it has
 * been open for a moment, so skimming with j does not mark everything.
 */
import { useCallback, useEffect, useState } from 'react';

export const READ_AFTER_MS = 1500;

const readKey = (project: string) => `hex.model.read.${project}`;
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
