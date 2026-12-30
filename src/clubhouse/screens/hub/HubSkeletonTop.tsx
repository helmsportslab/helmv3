'use client';

import { Skeleton } from '../../ui/States';
import { LargeTitleSkeleton } from '../../ui/LargeTitle';

/**
 * The phone skeleton's opening (CH-10405): the team line and the large title. The tab well is gone with the board (RD-003),
 * so the board's tiles follow at once. No badges and no main button while it loads (docs/clubhouse/team-hub SPEC 8).
 */
export function HubSkeletonTop() {
  return (
    <>
      <div className="ch-hb-h">
        <div className="is-plain">
          <Skeleton width={96} height={8} />
          <LargeTitleSkeleton width={150} />
        </div>
      </div>
    </>
  );
}

/**
 * The 4px over the desktop skeleton's title. The coach's role chip that once stood here is gone (W20), so both roles'
 * title blocks are the loaded page's height with this alone.
 */
export function HubSkeletonChip() {
  return <div className="ch-hn-skel__chip" />;
}
