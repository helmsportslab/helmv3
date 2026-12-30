'use client';

import type { ReactNode } from 'react';
import { useClubhouseRole } from '../../shell/context';
import { Skeleton } from '../../ui/States';

/** A bar centred in a box the height of its real line, so the text lands where the bar was. */
function Line({ height, children }: { height: number; children: ReactNode }) {
  return <div style={{ display: 'flex', alignItems: 'center', height }}>{children}</div>;
}

/**
 * Desktop Home's head in waiting, in the reader's own shape (the shell's role, as SkeletonPhoneHero): the coach's has the
 * brief's line; the player's is the date, the greeting and the two actions. So the dashboard that follows lands
 * where its bars were for either. Without a role (a test, a coach) it draws the coach's.
 */
export function SkeletonDeskHead() {
  const player = useClubhouseRole() === 'player';
  return (
    // Line for line as loaded (perf 2026-10-01, measured with `npm run clubhouse:perf`): the date, the greeting, the brief's line and the two actions,
    // on the card the board's loaded head wears for both (HomeBoard's BoardPage).
    <header className="ch-h-head ch-h-head--card" data-canopy-head="tight">
      <Line height={18}>
        <Skeleton width={140} height={13} />
      </Line>
      {/* The sans greeting's line in the framed head (46px as loaded; WebKit 1440, 2026-12-23). */}
      <Line height={46}>
        <Skeleton width={400} height={38} radius={10} />
      </Line>
      {/* The brief runs to two lines on the coach's head. */}
      {!player && (
        <Line height={42}>
          <div style={{ display: 'grid', gap: 'var(--ch-space-2)', width: '100%' }}>
            <Skeleton width="60%" height={14} />
            <Skeleton width="42%" height={14} />
          </div>
        </Line>
      )}
      <div className="ch-h-head__actions">
        <Skeleton width={150} height={36} radius={10} />
        <Skeleton width={130} height={36} radius={10} />
      </div>
    </header>
  );
}

