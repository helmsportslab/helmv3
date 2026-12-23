'use client';

import { useEffect, useRef } from 'react';
import type { ChMsg } from './model';

/**
 * A message that lands while the app is out of sight isn't marked read (useGolfMessages waits until it is seen). Coming
 * back to the open chat at its end is seeing it (item 32), so it is marked then; a reader scrolled up hasn't, and a chat
 * with nothing new is left alone. The thread the desktop opened by itself is not the viewer's to have read (70101).
 */
export function useReadOnReturn({ convId, atEnd, unread, msgs, markOpenRead }: { convId: string; atEnd: boolean; unread: number; msgs: readonly ChMsg[]; markOpenRead?: () => void }) {
  const theirs = [...msgs].reverse().find((m) => !m.mine)?.id ?? null;
  const live = useRef({ atEnd, unread, theirs, markOpenRead });
  useEffect(() => {
    live.current = { atEnd, unread, theirs, markOpenRead };
  });
  useEffect(() => {
    // The newest message from someone else when the app went out of sight; undefined while it is in sight.
    let left: string | null | undefined;
    const check = () => {
      if (document.visibilityState !== 'visible') {
        if (left === undefined) left = live.current.theirs;
        return;
      }
      if (left === undefined) return;
      const before = left;
      left = undefined;
      const now = live.current;
      if (now.atEnd && (now.unread > 0 || now.theirs !== before)) now.markOpenRead?.();
    };
    document.addEventListener('visibilitychange', check);
    window.addEventListener('pageshow', check);
    return () => {
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('pageshow', check);
    };
  }, [convId]);
}
