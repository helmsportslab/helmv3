'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { ChMessagesApi } from '../api/types';
import type { ChMsg } from '../model';
import { THREAD_SETTLE_MS } from '../use-thread-anchor';

/** Older messages are asked for this many screens from the top, so they are usually in before the reader gets there. */
const AHEAD_SCREENS = 1.5;
/** No scroll event for this long, and no finger down: the thread is still. */
const STILL_MS = 120;

/**
 * Resolves once the thread is still: no finger on it and no scrolling, momentum included. Rows put in above a moving
 * thread need its scroll position set, which on iPhone stops the momentum or jumps under the finger.
 */
export function whenStill(s: HTMLElement | null, touching: () => boolean): Promise<void> {
  if (!s) return Promise.resolve();
  return new Promise((resolve) => {
    let timer = 0;
    const check = () => {
      if (s.isConnected && touching()) {
        timer = window.setTimeout(check, STILL_MS);
        return;
      }
      s.removeEventListener('scroll', wait);
      resolve();
    };
    const wait = () => {
      clearTimeout(timer);
      timer = window.setTimeout(check, STILL_MS);
    };
    s.addEventListener('scroll', wait, { passive: true });
    wait();
  });
}

/**
 * How many messages have been added at the end since this conversation opened, plus the ones it opened with. Older pages
 * go in above, and are neither arrivals (useThreadAnchor), nor room to make, nor sends to stamp.
 */
export function useTailCount(convId: string, msgs: readonly ChMsg[]): number {
  const first = msgs[0]?.id ?? null;
  const [base, setBase] = useState({ convId, first, above: 0 });
  let now = base;
  if (base.convId !== convId) now = { convId, first, above: 0 };
  else if (base.first !== first) {
    const at = base.first ? msgs.findIndex((m) => m.id === base.first) : -1;
    now = { convId, first, above: base.above + Math.max(0, at) };
  }
  // Set while drawing, so the count and the rows are never one draw apart.
  if (now !== base) setBase(now);
  return Math.max(0, msgs.length - now.above);
}

/**
 * The conversation above its newest messages (messages-01): asks for older pages as the reader nears the top, and reads
 * back to a search hit or a quoted message that isn't loaded yet. `seeking` says a jump is waiting for its message.
 */
export function useThreadHistory(scroller: RefObject<HTMLElement | null>, api: ChMessagesApi, convId: string): { count: number; seeking: boolean } {
  const { older, msgs } = api;
  const target = api.focusMessageId ?? null;
  const count = useTailCount(convId, msgs);
  const touching = useRef(false);
  const live = useRef({ older, target });
  useEffect(() => {
    live.current = { older, target };
  });

  const near = useCallback(() => {
    const s = scroller.current;
    const { older: o, target: jump } = live.current;
    if (!s || !o?.hasOlder || o.loading || o.failed || jump) return;
    if (s.scrollTop > s.clientHeight * AHEAD_SCREENS) return;
    void o.loadOlder(() => whenStill(s, () => touching.current));
  }, [scroller]);

  useEffect(() => {
    const s = scroller.current;
    if (!s) return;
    // The thread is put at its end while it settles (useThreadAnchor): a scroll in that window is not the reader's.
    const from = performance.now() + THREAD_SETTLE_MS;
    const onScroll = () => {
      if (performance.now() >= from) near();
    };
    const down = () => {
      touching.current = true;
    };
    const up = (e: TouchEvent) => {
      touching.current = e.touches.length > 0;
    };
    s.addEventListener('scroll', onScroll, { passive: true });
    s.addEventListener('touchstart', down, { passive: true });
    s.addEventListener('touchend', up, { passive: true });
    s.addEventListener('touchcancel', up, { passive: true });
    return () => {
      touching.current = false;
      s.removeEventListener('scroll', onScroll);
      s.removeEventListener('touchstart', down);
      s.removeEventListener('touchend', up);
      s.removeEventListener('touchcancel', up);
    };
  }, [scroller, convId, near]);

  // A page that left the reader still near the top (short messages, or ones hidden from this viewer) asks for the next.
  const paged = msgs[0]?.id;
  const settled = useRef<{ convId: string; first?: string }>({ convId });
  useEffect(() => {
    const was = settled.current;
    settled.current = { convId, first: paged };
    if (was.convId === convId && was.first && was.first !== paged && !older?.loading) near();
  }, [convId, paged, older?.loading, near]);

  // The last jump that was read for, whatever came of it: it is not read for twice.
  const [sought, setSought] = useState<string | null>(null);
  const missing = useMemo(() => !!target && !msgs.some((m) => m.id === target), [target, msgs]);
  const seeking = missing && !!older && !api.msgsError && (!older.known || (older.hasOlder && sought !== target));
  const seek = seeking && older.known ? target : null;
  const loadTo = older?.loadTo;
  useEffect(() => {
    if (!seek || !loadTo) return;
    let on = true;
    void loadTo(seek).then(() => on && setSought(seek));
    return () => {
      on = false;
    };
  }, [seek, loadTo]);
  useEffect(() => {
    if (!target) setSought(null);
  }, [target]);

  return { count, seeking };
}
