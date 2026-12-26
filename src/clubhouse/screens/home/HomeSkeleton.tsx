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

/**
 * The board in waiting: the same grid and the same cards as the loaded page, a title each, grey blocks for what loads. Every height
 * is the loaded line's own (measured in the running app at 390 and 1440), so the cards stand where the loaded ones will (ALL-C29).
 */
function BoardSkel({ phone }: { phone: boolean }) {
  const role = useClubhouseRole();
  const player = role === 'player';
  /** A card whose name depends on who is looking keeps it back until the role is known: a player never sees a coach's titles flash by. */
  const titled = (coachs: string, players: string) => (role == null ? '' : player ? players : coachs);
  /** An older round's row: a coach's holds a name over its day and kind, a player's wraps on a phone. */
  const row = player ? (phone ? 69 : 38) : 47;
  /* The card heights the loaded board draws (WebKit 390 and 1440, 2026-12-23). */
  const h = phone
    ? { planTop: player ? 68 : 72, plan: player ? 143 : 82, chart: 146, latest: player ? 114 : 140, queue: player ? 30 : 42 }
    : { planTop: 46, plan: player ? 147 : 138, chart: player ? 146 : 176, latest: player ? 155 : 137, queue: 22 };
  return (
    <div className={'ch-h-board' + (phone ? ' is-phone' : '')} aria-hidden="true">
      {player && <UpNextSkel />}
      <HomeTile tile="plan" title="Today’s plan" mode="loading">
        <Block w="100%" h={h.planTop} />
        {!player && <Block w="60%" h={27} />}
        <Block w="100%" h={h.plan} />
      </HomeTile>
      <HomeTile tile="scoring" title={titled('Team scoring', 'Scoring')} mode="loading">
        {phone && !player && <Block w={220} h={32} />}
        <Block w={120} h={phone ? 44 : 56} />
        <Block w="70%" h={22} />
        <Block w="100%" h={h.chart} />
      </HomeTile>
      <HomeTile tile="rounds" title={titled('Recent rounds', 'Your rounds')} mode="loading">
        <Block w="100%" h={h.latest} />
        <Block w="100%" h={row} />
        <Block w="100%" h={row} />
      </HomeTile>
      <HomeTile tile="week" title="This week" mode="loading">
        <Block w="100%" h={40} />
        {!phone && !player && <Block w="100%" h={73} />}
      </HomeTile>
      <HomeTile tile="queue" title={titled('Waiting on you', 'From your coach')} mode="loading">
        <Block w={48} h={phone ? 44 : 56} />
        <Block w="60%" h={10} round />
        <Block w="80%" h={h.queue} />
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
            <div className="ch-h-skl is-date">
              <Skeleton width={150} height={15} />
            </div>
            <div className="ch-h-skl is-greet">
              <Skeleton width={260} height={34} radius={8} />
            </div>
            {player ? (
              <div className="ch-h-skl is-keys">
                <Skeleton width="100%" height={44} radius={12} />
              </div>
            ) : (
              <div className="ch-h-skl is-brief">
                <Skeleton width="90%" height={17} />
                <Skeleton width="60%" height={17} />
              </div>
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
