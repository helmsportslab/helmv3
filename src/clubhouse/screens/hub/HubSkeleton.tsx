'use client';

import type { ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { Skeleton } from '../../ui/States';
import { parseHubTab, type ChHubTab } from '../../lib/hub-tabs';
import { useClubhouseRole } from '../../shell/context';
import { HubSkeletonChip, HubSkeletonTop } from './HubSkeletonTop';
import '../../styles/hub.css';
import '../../styles/team-hub.css';

/** The route's loading.tsx. A workspace in the address (`?tab=`) is a panel over the board, so the board is what waits (GAP-S-17). */
export function HubRouteSkeleton() {
  const role = useClubhouseRole() === 'player' ? 'player' : 'coach';
  return <HubSkeleton tab={parseHubTab(useSearchParams().get('tab') ?? undefined, role)} />;
}

/** One tile in waiting: its title bar, then the shape of what the loaded tile holds, on the loaded tile's own seams. */
function SkelTile({ tab, children, forest = false, head = 96 }: { tab: string; children: ReactNode; forest?: boolean; head?: number }) {
  return (
    <section className={'ch-sl-tile is-skel' + (forest ? ' ch-sl-pass' : '')} data-slips-tab={tab} aria-hidden="true">
      <div className="ch-sl-h">
        <Skeleton shape={forest ? 'feature' : undefined} width={head} height={18} />
      </div>
      {children}
    </section>
  );
}

/** The six tiles of the board in waiting (RD-003): a slip, a pass, the week, tasks, a notice and documents, in the loaded grid. */
function Board() {
  return (
    <div className="ch-sl-board" data-ch-skel="board">
      <SkelTile tab="rounds" head={120}>
        <div className="ch-sl-slip is-skel">
          <div className="ch-sl-slip__main">
            <Skeleton width="55%" height={18} />
            <Skeleton width={64} height={44} />
            <Skeleton width="100%" height={10} />
          </div>
        </div>
        {/* The scores against par under the slips. */}
        <Skeleton width="62%" height={16} />
        <Skeleton width="100%" height={132} radius={14} />
      </SkelTile>
      <SkelTile tab="travel" forest head={160}>
        <Skeleton shape="feature" width="70%" height={22} />
        <Skeleton shape="feature" width="100%" height={40} />
        <Skeleton shape="feature" width={96} height={40} />
        <Skeleton shape="feature" width="64%" height={16} />
      </SkelTile>
      <SkelTile tab="week" head={88}>
        <Skeleton width="60%" height={28} />
        <Skeleton width="100%" height={56} radius={14} />
        <Skeleton width="72%" height={14} />
        <Skeleton width="66%" height={14} />
      </SkelTile>
      <SkelTile tab="tasks" head={64}>
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} width={`${86 - i * 12}%`} height={14} />
        ))}
      </SkelTile>
      <SkelTile tab="ann" head={104}>
        <Skeleton width="90%" height={22} />
        <Skeleton width="60%" height={22} />
      </SkelTile>
      <SkelTile tab="docs" head={96}>
        <Skeleton width="70%" height={72} radius={10} />
      </SkelTile>
    </div>
  );
}

/**
 * Route loading for Team Hub (CH-10405; SPEC 8): the header and the six tiles of the board, in the loaded page's places. No
 * badges and no main button. On a phone the opening takes the phone's shape (HubSkeletonTop); hub.css switches the two in
 * CSS, since this renders on the server.
 */
export function HubSkeleton({ tab = 'home' }: { tab?: ChHubTab } = {}) {
  // The pass card and the pinned pair differ in height by role (team-hub.css).
  const role = useClubhouseRole() === 'player' ? 'player' : 'coach';
  return (
    <main className="ch-hb ch-hb--skel ch-hn-skel is-next" data-role={role} data-canopy="" aria-busy="true" aria-label="Loading Team Hub" data-ch-code="CH-10405" data-tab={tab}>
      <header className="ch-hb-h" data-canopy-head="tight">
        <div>
          <HubSkeletonChip />
          <Skeleton width={220} height={40} radius={10} />
          <div className="ch-hn-skel__gap" />
          <Skeleton width={150} height={13} />
        </div>
      </header>
      <div className="ch-hb-skelm">
        <HubSkeletonTop />
      </div>
      <div className="ch-sl-page">
        <Board />
      </div>
    </main>
  );
}
