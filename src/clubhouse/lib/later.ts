'use client';

import { useCallback, useEffect, useSyncExternalStore, type ComponentType } from 'react';
import { chAfterArrival } from './nav-motion';
import { chReport } from './track';

/**
 * A part of the shell that is not in the first download (ALL-C10): the search, the bell's cards. Every page carries the
 * shell, so what a person opens now and then is fetched apart from it: once the page is up and idle, or at once when it
 * is asked for first. Fetched once and kept, so from then on it draws in the same frame as the press, as if it had
 * always been there.
 *
 * Not `lazy()`: a fetch that failed (no signal, a deploy that moved the file) stays failed there for the visit, and its
 * throw takes the frame down. Here it is a plain answer the caller can show, and the next ask tries again.
 */
export interface ChLater<P> {
  /** Fetches it, or joins the fetch under way. Resolves either way: read `part` or `failed`. */
  load: () => Promise<void>;
  subscribe: (heard: () => void) => () => void;
  state: () => ChLaterState<P>;
}

export interface ChLaterState<P> {
  Part: ComponentType<P> | null;
  failed: boolean;
}

export function chLater<P>(name: string, fetchPart: () => Promise<ComponentType<P>>): ChLater<P> {
  let now: ChLaterState<P> = { Part: null, failed: false };
  let going: Promise<void> | null = null;
  const heard = new Set<() => void>();
  const set = (next: ChLaterState<P>) => {
    now = next;
    heard.forEach((h) => h());
  };
  return {
    load: () => {
      if (now.Part) return Promise.resolve();
      if (going) return going;
      if (now.failed) set({ Part: null, failed: false });
      going = fetchPart()
        .then((Part) => set({ Part, failed: false }))
        .catch((err: unknown) => {
          chReport(err, { surface: 'shell.later', action: name, severity: 'low' });
          set({ Part: null, failed: true });
        })
        .finally(() => {
          going = null;
        });
      return going;
    },
    subscribe: (h) => {
      heard.add(h);
      return () => heard.delete(h);
    },
    state: () => now,
  };
}

const NOT_YET: ChLaterState<never> = { Part: null, failed: false };

/**
 * The part and whether it could not be fetched. `wanted` (it is open) fetches at once; otherwise it is fetched ahead when
 * the page is idle and nothing is arriving, unless `ahead` is off (a part this device never opens). A fetch ahead that failed says nothing until the part is wanted, and wanting
 * it asks again.
 */
export function useChLater<P>(later: ChLater<P>, wanted: boolean, ahead = true): ChLaterState<P> & { retry: () => void } {
  const { Part, failed } = useSyncExternalStore(later.subscribe, later.state, () => NOT_YET as ChLaterState<P>);
  const retry = useCallback(() => void later.load(), [later]);
  useEffect(() => {
    if (wanted) void later.load();
  }, [later, wanted]);
  useEffect(() => {
    if (!ahead) return;
    let after = () => {};
    const go = () => {
      after = chAfterArrival(retry);
    };
    const idle = typeof window.requestIdleCallback === 'function';
    const handle = idle ? window.requestIdleCallback(go, { timeout: 4000 }) : window.setTimeout(go, 2000);
    return () => {
      if (idle) window.cancelIdleCallback(handle);
      else window.clearTimeout(handle);
      after();
    };
  }, [retry, ahead]);
  return { Part, failed, retry };
}
