'use client';

import type { ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { Skeleton } from '../../ui/States';
import { parseHubTab, type ChHubTab } from '../../lib/hub-tabs';
import { useClubhouseRole } from '../../shell/context';
import { HubSkeletonChip, HubSkeletonTop } from './HubSkeletonTop';
import '../../styles/hub.css';
import '../../styles/team-hub.css';

/** The route's loading.tsx: `?tab=` (tasks, travel, docs, ann) decides the panel the skeleton draws, never Home first (GAP-S-17). */
export function HubRouteSkeleton() {
  const role = useClubhouseRole() === 'player' ? 'player' : 'coach';
  return <HubSkeleton tab={parseHubTab(useSearchParams().get('tab') ?? undefined, role)} />;
}

/** The forest focal card in waiting (SPEC 8): its eyebrow, the name and dates, and the rail's three stops. */
function SkelFocal() {
  return (
    <div className="ch-hn-focal is-skel" aria-hidden="true">
      <Skeleton shape="feature" width={72} height={12} />
      <span className="ch-hn-skel__name">
        <Skeleton shape="feature" width="62%" height={24} />
        <Skeleton shape="feature" width="40%" height={14} />
      </span>
      <span className="ch-hn-skel__rail">
        {[0, 1, 2].map((i) => (
          <span key={i}>
            <Skeleton shape="feature" width={48} height={11} />
            <Skeleton shape="feature" width="80%" height={14} />
          </span>
        ))}
      </span>
    </div>
  );
}

/** A card in waiting (SPEC 8): its heading, then list rows with a 32px square and two bars, on the loaded card's seams. */
function SkelCard({ rows, head = 96 }: { rows: number; head?: number }) {
  return (
    <section className="ch-hn-card" aria-hidden="true">
      <div className="ch-hn-card__h">
        <Skeleton width={head} height={16} />
      </div>
      <div className="ch-hn-skel__rows">
        {Array.from({ length: rows }, (_, i) => (
          <span key={i} className="ch-hn-skel__row">
            <span className="ch-hn-sq is-soft" />
            <span>
              <Skeleton width={`${64 - (i % 2) * 18}%`} height={14} />
              <Skeleton width={`${38 - (i % 2) * 10}%`} height={12} />
            </span>
          </span>
        ))}
      </div>
    </section>
  );
}

/** The open tab's body in waiting, in the loaded tab's own layout ("Next up", SPEC 3 to 7): two columns on a desk, one on a phone. */
function Panel({ tab, phone }: { tab: ChHubTab; phone: boolean }) {
  const [main, side]: [ReactNode, ReactNode] =
    tab === 'home'
      ? [
          <>
            <SkelFocal />
            <SkelCard rows={4} head={104} />
          </>,
          <>
            <SkelCard rows={3} head={88} />
            <SkelCard rows={2} head={96} />
          </>,
        ]
      : tab === 'travel'
        ? [
            <>
              <SkelFocal />
              <SkelCard rows={3} head={88} />
            </>,
            <SkelCard rows={2} head={96} />,
          ]
        : tab === 'tasks'
          ? [<SkelCard key="b" rows={1} head={150} />, <SkelCard key="l" rows={4} head={64} />]
          : tab === 'ann'
            ? [<SkelCard key="l" rows={2} head={120} />, <SkelCard key="o" rows={3} head={104} />]
            : [<SkelCard key="a" rows={3} head={72} />, <SkelCard key="b" rows={2} head={88} />];
  return (
    <div className={'ch-hn' + (phone ? ' is-phone' : '')} data-ch-skel-tab={tab}>
      {phone || tab === 'tasks' || tab === 'docs' ? (
        <div className="ch-hn-stack">
          {main}
          {side}
        </div>
      ) : (
        <div className="ch-hn-cols">
          <div className="ch-hn-stack">{main}</div>
          <div className="ch-hn-stack">{side}</div>
        </div>
      )}
    </div>
  );
}

/**
 * Route loading for Team Hub (CH-10405; SPEC 8): the header, the tab bar and the open tab's cards (Home by default), in
 * the loaded page's places. No badges and no main button. On a phone the opening and the tabs take the phone's shape
 * (HubSkeletonTop); hub.css switches the two in CSS, since this renders on the server.
 */
export function HubSkeleton({ tab = 'home' }: { tab?: ChHubTab } = {}) {
  return (
    <main className="ch-hb ch-hb--skel is-next" data-canopy="" aria-busy="true" aria-label="Loading Team Hub" data-ch-code="CH-10405" data-tab={tab}>
      <header className="ch-hb-h" data-canopy-head="tight">
        <div>
          <HubSkeletonChip />
          <Skeleton width={220} height={40} radius={10} />
          <div className="ch-hn-skel__gap" />
          <Skeleton width={150} height={13} />
        </div>
      </header>
      <div className="ch-hb-seg" aria-hidden="true">
        <Skeleton width={440} height={36} radius={10} />
      </div>
      <Panel tab={tab} phone={false} />
      <div className="ch-hb-skelm">
        <HubSkeletonTop />
        <Panel tab={tab} phone />
      </div>
    </main>
  );
}
