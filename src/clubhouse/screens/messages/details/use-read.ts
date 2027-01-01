'use client';

import { useEffect, useState } from 'react';

/**
 * One card's own read: asked when the card mounts and again on Try again. The loader answers null for "could not read" and has
 * already reported it (data/thread-context.ts), so a late answer for a conversation since left is simply dropped.
 */
export function useRead<T>(load: (() => Promise<T | null>) | null, key: string): { value: T | null; failed: boolean; retry: () => void } {
  const [state, setState] = useState<{ key: string; value: T | null; failed: boolean }>({ key, value: null, failed: false });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!load) return;
    let live = true;
    setState({ key, value: null, failed: false });
    void load().then((value) => live && setState({ key, value, failed: value === null }));
    return () => {
      live = false;
    };
    // `key` names what `load` reads; the function itself is made anew each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt]);
  const mine = state.key === key;
  return { value: mine ? state.value : null, failed: mine && state.failed, retry: () => setAttempt((n) => n + 1) };
}
