import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { PEOPLE_STALE_MS } from './people';

/** Where a list the search reads as it opens stands: not asked for yet, on its way, here, or not come (in whole or in part). */
export type ChReadState = 'idle' | 'loading' | 'ready' | 'failed';

/** One scope's read: when its list came (0 while it is owed), whether one is out, and whether a whole list is held. */
interface Held {
  scope: string;
  at: number;
  busy: boolean;
  have: boolean;
}

/**
 * One of the lists the search reads as it opens (a coach's players; their tournaments and qualifiers), for one person on
 * one team. `read` asks for it when there is none, or when the one held is over a minute old (SET-C68), and does nothing
 * otherwise, so an opening and the search's Try again can both call it. The first read says it is loading; a later one is
 * quiet, and the list already here stays if it doesn't come. An answer for a scope that has since changed is dropped.
 */
export function usePaletteRead<T>({
  on,
  scope,
  load,
  whole,
  take,
}: {
  on: boolean;
  scope: string;
  load: () => Promise<T | null>;
  /** False when only part of the list came: what came is searched, and the search says the rest didn't (SET-C67). */
  whole?: (value: T) => boolean;
  take: (value: T, scope: string) => void;
}): { state: ChReadState; read: () => void } {
  const [state, setState] = useState<ChReadState>('idle');
  const held = useRef<Held | null>(null);
  const fns = useRef({ load, whole, take });
  fns.current = { load, whole, take };
  useLayoutEffect(() => {
    held.current = null;
    setState('idle');
  }, [scope]);
  useEffect(
    () => () => {
      held.current = null;
    },
    [],
  );
  const read = useCallback(() => {
    if (!on) return;
    const was = held.current;
    if (was && (was.busy || (was.at > 0 && Date.now() - was.at < PEOPLE_STALE_MS))) return;
    const mine: Held = { scope, at: 0, busy: true, have: was?.have ?? false };
    held.current = mine;
    if (!mine.have) setState('loading');
    const settle = (value: T | null) => {
      if (held.current !== mine) return;
      mine.busy = false;
      const all = value !== null && (fns.current.whole?.(value) ?? true);
      if (value !== null && (all || !mine.have)) fns.current.take(value, mine.scope);
      if (all) {
        mine.at = Date.now();
        mine.have = true;
      }
      setState(mine.have ? 'ready' : 'failed');
    };
    fns.current.load().then(settle, () => settle(null));
  }, [on, scope]);
  return { state, read };
}
