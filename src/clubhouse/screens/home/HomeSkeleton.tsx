'use client';

import { useClubhouseRole } from '../../shell/context';
import { Skeleton } from '../../ui/States';
import { HomeTile } from './HomeTile';
import { SkeletonDeskHead } from './SkeletonDeskHead';
import '../../styles/home.css';

/** A grey block where a value goes: the card's own title stays, its numbers wait (HomeTile mode "loading"). */
function Block({ w, h, round = false }: { w: number | string; h: number; round?: boolean }) {
  return <Skeleton width={w} height={h} radius={round ? 999 : 8} />;
}

/** Up next in waiting: the green card with its blocks at white 12%, as tall as the loaded card. */
export function UpNextSkel({ phone, player }: { phone: boolean; player: boolean }) {
  return (
    <div className="ch-h-slot" data-slot="upnext">
      <div className="ch-h-up is-skeleton" data-tile="upnext">
        <p className="ch-h-up__k">Up next</p>
        <span className="ch-h-sk is-kicker" />
        <span className="ch-h-sk is-count" />
        <span className="ch-h-sk is-title" />
        <span className="ch-h-sk is-when" />
        {phone && !player && <span className="ch-h-sk is-chip" />}
        {!player && (
          <div className="ch-h-up__f">
            <span className="ch-h-sk is-foot" />
            <span className="ch-h-sk is-pill" />
          </div>
        )}
      </div>
    </div>
  );
}

/** A coach's two keys under Up next on the phone, in waiting. */
export function ActsSkel() {
  return (
    <div data-slot="acts">
      <Skeleton width="100%" height={50} radius={12} />
    </div>
  );
}

type CardSkelProps = { phone: boolean; player: boolean; /** Empty while who is looking is unknown. */ title?: string };

export function PlanSkel({ phone }: { phone: boolean }) {
  return (
    <HomeTile tile="plan" title="Today’s plan" mode="loading">
      <Block w="100%" h={phone ? 52 : 44} />
      <Block w="100%" h={phone ? 80 : 120} />
      <Block w="100%" h={phone ? 24 : 18} />
    </HomeTile>
  );
}

export function ScoringSkel({ phone, player, title = player ? 'Scoring' : 'Team scoring' }: CardSkelProps) {
  return (
    <HomeTile tile="scoring" title={title} mode="loading">
      <Block w={120} h={44} />
      <Block w="70%" h={18} />
      <Block w="100%" h={phone ? 150 : 190} />
    </HomeTile>
  );
}

export function RoundsSkel({ phone, player, title = player ? 'Your rounds' : 'Recent rounds' }: CardSkelProps) {
  return (
    <HomeTile tile="rounds" title={title} mode="loading">
      <Block w="100%" h={48} />
      <Block w="100%" h={phone ? (player ? 104 : 130) : 84} />
      <Block w="100%" h={44} />
      <Block w="100%" h={44} />
    </HomeTile>
  );
}

export function WeekSkel({ phone, player }: CardSkelProps) {
  return (
    <HomeTile tile="week" title="This week" mode="loading">
      <Block w="100%" h={phone ? 80 : 60} />
      <Block w="70%" h={phone ? (player ? 46 : 30) : 18} />
    </HomeTile>
  );
}

export function QueueSkel({ phone, player, title = player ? 'From your coach' : 'Waiting on you' }: CardSkelProps) {
  return (
    <HomeTile tile="queue" title={title} mode="loading">
      <Block w={48} h={phone ? 64 : 44} />
      <Block w="80%" h={phone ? 20 : 12} round />
      <Block w="60%" h={phone ? 30 : 18} />
    </HomeTile>
  );
}

/** The board in waiting: the same grid and the same cards as the loaded page, a title each, grey blocks for what loads. */
function BoardSkel({ phone }: { phone: boolean }) {
  const role = useClubhouseRole();
  const at = { phone, player: role === 'player' };
  // A card whose name depends on who is looking keeps it back until the role is known: a player never sees a coach's titles flash by.
  const card = role == null ? { ...at, title: '' } : at;
  return (
    <div className={'ch-h-board' + (phone ? ' is-phone' : '')} aria-hidden="true">
      <UpNextSkel {...at} />
      {phone && role === 'coach' && <ActsSkel />}
      <PlanSkel phone={phone} />
      <ScoringSkel {...card} />
      <RoundsSkel {...card} />
      <WeekSkel {...at} />
      <QueueSkel {...card} />
    </div>
  );
}

/** Route loading for Home: the same frame as the page, so nothing shifts when data lands. Phone and desktop are both drawn; the stylesheet shows the one that fits. */
export function HomeSkeleton() {
  const player = useClubhouseRole() === 'player';
  return (
    <main className="ch-h-main ch-h-main--dash ch-h-main--board" aria-busy="true" aria-label="Loading Home" data-ch-code="CH-2401" data-canopy="">
      <div className="ch-hm-skel ch-h-bskel" aria-hidden="true">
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
        </div>
        <div className="ch-hm-body ch-h-bbody">
          <BoardSkel phone />
        </div>
      </div>
      <SkeletonDeskHead />
      <BoardSkel phone={false} />
    </main>
  );
}
