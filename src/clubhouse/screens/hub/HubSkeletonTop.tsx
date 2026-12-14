'use client';

import { Skeleton } from '../../ui/States';
import { LargeTitleSkeleton } from '../../ui/LargeTitle';

/**
 * The phone skeleton's opening (CH-10405): the team line and the large title, then the one Segmented's place at its 44px
 * phone height (S6, 10 Dec 2026), so the page lands where its skeleton stood for either role. No badges and no main
 * button while it loads (docs/clubhouse/team-hub SPEC 8).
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
      <div className="ch-hb-seg" aria-hidden="true">
        <Skeleton width="100%" height={44} radius={12} />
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
