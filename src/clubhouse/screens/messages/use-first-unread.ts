'use client';

import { useEffect, useLayoutEffect, useState, type RefObject } from 'react';
import type { ChMessagesApi } from './api/types';
import type { ChConv } from './model';
import { firstUnreadId } from './thread/model';
import { THREAD_SETTLE_MS } from './use-thread-anchor';

/** The id of the New line in the thread, for going to it. */
export const NEW_LINE_ID = 'ch-ms-new-line';
/** A thread whose unread messages haven't all shown by then opens at its end, as before. */
const GIVE_UP_AFTER_MS = 4000;

/**
 * Where a thread opens (item 92): at the first message unread when it was picked, under a "New" line that stays for the
 * visit. `messageId` is null with nothing unread. `holding` says the end-anchor must stand aside (useThreadAnchor
 * `paused`): while the line's place isn't known yet, and while the thread settles at it. A search hit wins over unread.
 */
export function useFirstUnread(api: ChMessagesApi, conv: ChConv, focusing: boolean): { messageId: string | null; holding: boolean; settled: () => void } {
  const unread = api.openedUnread ?? 0;
  const [found, setFound] = useState<{ convId: string; id: string | null } | null>(null);
  const [settledFor, setSettledFor] = useState<string | null>(null);
  const mine = found?.convId === conv.id ? found : null;
  const { msgs, msgsLoading, msgsError, older } = api;
  const others = unread > 0 && !mine ? msgs.filter((m) => !m.mine && !m.deleted).length : 0;
  // A thread drawn from what was kept on the device may not hold the newest yet: wait for the list's last message.
  const newest = msgs[msgs.length - 1];
  const current = !!newest && (!conv.lastAt || Date.parse(newest.at) >= Date.parse(conv.lastAt));
  if (unread > 0 && !mine && !focusing && !msgsLoading && !msgsError && current && (others >= unread || !older?.hasOlder)) {
    setFound({ convId: conv.id, id: firstUnreadId(msgs.filter((m) => !m.deleted), unread) });
  }
  if (unread > 0 && !mine && focusing) setFound({ convId: conv.id, id: null });
  // More unread than the loaded pages hold: read back until they are all there.
  const short = unread > 0 && !mine && current && others < unread && !!older?.hasOlder && !older.loading && !older.failed;
  const loadOlder = older?.loadOlder;
  useEffect(() => {
    if (short) void loadOlder?.();
  }, [short, loadOlder]);
  const waiting = unread > 0 && !mine && !focusing;
  useEffect(() => {
    if (!waiting) return;
    const t = window.setTimeout(() => setFound({ convId: conv.id, id: null }), GIVE_UP_AFTER_MS);
    return () => window.clearTimeout(t);
  }, [waiting, conv.id]);
  const messageId = mine?.id ?? null;
  return { messageId, holding: waiting || (!!messageId && settledFor !== conv.id), settled: () => setSettledFor(conv.id) };
}

/**
 * Goes to the New line once it is drawn, and holds there while the thread settles (a pushed thread has its scroll reset
 * under it, P007 D1) or until the reader touches it. Then `onSettled` gives the thread back to its own anchor, told
 * whether the reader is at the end.
 */
export function useOpenAtUnread(scroller: RefObject<HTMLElement | null>, convId: string, messageId: string | null, onSettled: () => void) {
  useLayoutEffect(() => {
    const s = scroller.current;
    if (!s || !messageId) return;
    const go = () => s.querySelector<HTMLElement>(`[id="${NEW_LINE_ID}"]`)?.scrollIntoView?.({ block: 'start', behavior: 'instant' });
    let done = false;
    let frame = 0;
    const input = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
    const finish = () => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
      s.removeEventListener('scroll', hold);
      for (const t of input) s.removeEventListener(t, finish);
      onSettled();
    };
    function hold() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!done) go();
      });
    }
    go();
    s.addEventListener('scroll', hold, { passive: true });
    for (const t of input) s.addEventListener(t, finish, { passive: true });
    const timer = window.setTimeout(finish, THREAD_SETTLE_MS);
    frame = requestAnimationFrame(() => go());
    return () => {
      done = true;
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
      s.removeEventListener('scroll', hold);
      for (const t of input) s.removeEventListener(t, finish);
    };
    // Once per conversation and line; `onSettled` is a new function each render.
  }, [convId, messageId]); // eslint-disable-line react-hooks/exhaustive-deps
}
