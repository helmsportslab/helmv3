'use client';

import { useState } from 'react';

/**
 * The Undo window as a ring that empties, with the seconds left inside it. Linear, because it is a clock. It is drawn from the
 * time left when it arrives (the end is the server's, `held_until`), so mount it with the hold and keep it to the end. Used by a
 * card's own countdown and by the bar that holds several cards under one Undo.
 */
export function HoldRing({ until, seconds, frozen }: { until: string | null; /** Null once the window has closed, or Undo was pressed: the ring stays, the number goes. */ seconds: number | null; frozen: boolean }) {
  const [ms] = useState(() => (until ? Math.max(0, Date.parse(until) - Date.now()) : 0));
  return (
    <span className={'cd' + (frozen ? ' is-frozen' : '')} aria-hidden="true">
      <svg viewBox="0 0 28 28" fill="none">
        <circle className="trk" cx="14" cy="14" r="12" />
        <circle className="drn" cx="14" cy="14" r="12" pathLength="100" suppressHydrationWarning style={{ animationDuration: `${ms}ms`, ['--ch-rm-animation' as string]: `${ms}ms` }} />
      </svg>
      {seconds !== null && <span className="n ch-num">{seconds}</span>}
    </span>
  );
}
