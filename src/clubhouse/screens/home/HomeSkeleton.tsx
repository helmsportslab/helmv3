'use client';

import type { ReactNode } from 'react';
import { useClubhouseRole } from '../../shell/context';
import { Skeleton } from '../../ui/States';
import { Dial } from './Dial';
import { HomeTile } from './HomeTile';
import { SkeletonDeskHead } from './SkeletonDeskHead';
import '../../styles/home.css';

/** A grey block where a value goes: the card's own title stays, its numbers wait (HomeTile mode "loading"). */
function Block({ w, h, round = false }: { w: number | string; h: number; round?: boolean }) {
  return <Skeleton width={w} height={h} radius={round ? 999 : 8} />;
}

/** A player's Up next in waiting: the green card with its blocks at white 12%, as tall as the loaded card. */
function UpNextSkel() {
  return (
    <div className="ch-h-slot" data-slot="upnext">
      <div className="ch-h-up is-skeleton" data-tile="upnext">
        <p className="ch-h-up__k">Up next</p>
        <span className="ch-h-sk is-kicker" />
        <span className="ch-h-sk is-count" />
        <span className="ch-h-sk is-title" />
        <span className="ch-h-sk is-when" />
      </div>
    </div>
  );
}

/** The coach's Up next in waiting: its dial unlit, one bar where the clock goes. */
function LeadSkel() {
  return (
    <div className="ch-h-lead">
      <div className="ch-h-slot" data-slot="upnext">
        <div className="ch-h-up is-skeleton" data-tile="upnext">
          <p className="ch-h-up__k">Up next</p>
          <Dial lit={0}>
            <span className="ch-h-sk is-count" />
          </Dial>
          <span className="ch-h-sk is-title" />
          <span className="ch-h-sk is-when" />
          <span className="ch-h-sk is-foot" />
        </div>
      </div>
    </div>
  );
}

/** The board in waiting: the same grid and the same cards as the loaded page, a title each, grey blocks for what loads. */
function BoardSkel({ phone }: { phone: boolean }) {
  const player = useClubhouseRole() === 'player';
  return (
    <div className={'ch-h-board' + (phone ? ' is-phone' : '')} aria-hidden="true">
      {player && <UpNextSkel />}
      <HomeTile tile="plan" title="Today’s plan" mode="loading">
        <Block w="100%" h={phone ? 52 : 44} />
        <Block w="100%" h={phone ? 80 : 120} />
        <Block w="100%" h={phone ? 24 : 18} />
      </HomeTile>
      <HomeTile tile="scoring" title={player ? 'Scoring' : 'Team scoring'} mode="loading">
        <Block w={120} h={44} />
        <Block w="70%" h={18} />
        <Block w="100%" h={phone ? 150 : 190} />
      </HomeTile>
      <HomeTile tile="rounds" title={player ? 'Your rounds' : 'Recent rounds'} mode="loading">
        <Block w="100%" h={48} />
        <Block w="100%" h={phone ? (player ? 104 : 130) : 84} />
        <Block w="100%" h={44} />
        <Block w="100%" h={44} />
      </HomeTile>
      <HomeTile tile="week" title="This week" mode="loading">
        <Block w="100%" h={phone ? 80 : 60} />
        <Block w="70%" h={phone ? (player ? 46 : 30) : 18} />
      </HomeTile>
      <HomeTile tile="queue" title={player ? 'From your coach' : 'Waiting on you'} mode="loading">
        <Block w={48} h={phone ? 64 : 44} />
        <Block w="80%" h={phone ? 20 : 12} round />
        <Block w="60%" h={phone ? 30 : 18} />
      </HomeTile>
    </div>
  );
}

/** Route loading for Home: the same frame as the page, so nothing shifts when data lands. Phone and desktop are both drawn; the stylesheet shows the one that fits. */
export function HomeSkeleton() {
  const player = useClubhouseRole() === 'player';
  // The coach's head is the green hero, as loaded: the greeting, then the dial.
  const hero = (head: ReactNode) =>
    player ? (
      head
    ) : (
      <div className="ch-h-hero">
        {head}
        <LeadSkel />
      </div>
    );
  return (
    <main className="ch-h-main ch-h-main--dash ch-h-main--board" aria-busy="true" aria-label="Loading Home" data-ch-code="CH-2401" data-canopy="" data-lit={player ? undefined : ''}>
      <div className="ch-hm-skel ch-h-bskel" aria-hidden="true">
        {hero(
          <div className="ch-h-bhead">
            <Skeleton width={150} height={15} />
            <Skeleton width={260} height={34} radius={8} />
            {player ? (
              <Skeleton width="100%" height={44} radius={12} />
            ) : (
              <>
                <Skeleton width="90%" height={17} />
                <Skeleton width="60%" height={17} />
              </>
            )}
          </div>,
        )}
        <div className="ch-hm-body ch-h-bbody">
          <BoardSkel phone />
        </div>
      </div>
      {player ? (
        <SkeletonDeskHead />
      ) : (
        <div className="ch-h-hero" aria-hidden="true">
          <SkeletonDeskHead />
          <LeadSkel />
        </div>
      )}
      <BoardSkel phone={false} />
    </main>
  );
}
