'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { tourTime } from './format';
import { useStalePage } from './keep-good';
import '../../styles/tournaments-live.css';

/** How often a page re-reads while a round is in play: the tournament tables are not in the realtime publication. */
export const LIVE_REFRESH_MS = 30_000;
/** Re-reads in a row with no answer before the page says it can't update. */
const MISSES = 3;

/**
 * Re-reads the page on a timer while `active`, and when the tab comes back (a hidden tab does not poll). `readAt` is when
 * the server read what is on screen: it moves with every read that lands. True once three re-reads in a row brought
 * nothing back (TRN-C10), so old scores are never shown as current. Counted in tries, not on the device's clock, which
 * may be wrong. With no connection the try is counted and not sent: the router answers a failed one by leaving the page.
 */
export function useLiveRefresh(active: boolean, readAt: string, ms: number = LIVE_REFRESH_MS): boolean {
  const router = useRouter();
  const tries = useRef(0);
  const [behindAt, setBehindAt] = useState<string | null>(null);
  useEffect(() => {
    tries.current = 0;
    if (!active) return;
    const tick = () => {
      if (document.visibilityState !== 'visible') return;
      if (tries.current >= MISSES) setBehindAt(readAt);
      tries.current += 1;
      if (navigator.onLine) router.refresh();
    };
    const t = window.setInterval(tick, ms);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('online', tick);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('online', tick);
    };
  }, [active, ms, readAt, router]);
  return active && behindAt === readAt;
}

/** When the scores on screen were read, and, while the round is played, that the page keeps up or can't. */
export function LiveStamp({ readAt, timezone, playing, behind }: { readAt: string; timezone: string; playing: boolean; behind: boolean }) {
  // Under "This page may be out of date" it says only when the scores were read, not that the page keeps up.
  const stale = useStalePage();
  return (
    <span className={'ch-tour-live-muted' + (behind ? ' is-behind' : '')} data-ch-live-asof="">
      Updated <span className="ch-num">{tourTime(readAt, timezone)}</span>
      {playing && !behind && !stale ? ' · every 30 seconds' : ''}
      {/* Said once when it starts, not on every try. */}
      <span role="status">{behind ? ' · Can’t update, retrying' : ''}</span>
    </span>
  );
}
