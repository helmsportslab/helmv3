'use client';

import { createContext, useCallback, useEffect, useRef, useState } from 'react';

/**
 * Option A's offline queue (BUILD step 6, DATA-CONTRACT "Offline queue"): a question asked while the device is offline waits where
 * the coach can see it, says "Sends when you're online", and goes out by itself, once, when the connection is back and nothing
 * else is being answered. It is held in memory only: closing the page drops it, and the composer already says so by showing it.
 * Absent (today's look): a send offline is refused with the shell's toast, as before.
 */
export const AskOfflineQueue = createContext<((text: string) => void) | undefined>(undefined);

export function useOfflineQueue(send: (text: string) => void, online: boolean, busy: boolean): { queued: string[]; hold: (text: string) => void } {
  const [queued, setQueued] = useState<string[]>([]);
  const hold = useCallback((text: string) => setQueued((q) => [...q, text]), []);
  // One goes out, then the next waits until that one has been answered (the chat goes busy and idle again). Coming back online
  // also clears the guard, so a send the chat refused cannot hold the rest for ever.
  const sent = useRef(false);
  useEffect(() => {
    if (busy) sent.current = false;
  }, [busy]);
  useEffect(() => {
    sent.current = false;
  }, [online]);
  useEffect(() => {
    if (!online || busy || sent.current || queued.length === 0) return;
    sent.current = true;
    const [next, ...rest] = queued;
    setQueued(rest);
    send(next!);
  }, [online, busy, queued, send]);
  return { queued, hold };
}
