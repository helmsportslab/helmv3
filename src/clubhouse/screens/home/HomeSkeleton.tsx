'use client';

import { useClubhouseRole } from '../../shell/context';
import { Skeleton } from '../../ui/States';
import { HomeTile } from './HomeTile';
import { SkeletonDeskHead } from './SkeletonDeskHead';
import '../../styles/home.css';

/** One of the phone week's three coming events, as tall as the loaded one. */
const WEEK_ROW = 63;

/** A grey block where a value goes: the card's own title stays, its numbers wait (HomeTile mode "loading"). */
function Block({ w, h, round = false }: { w: number | string; h: number; round?: boolean }) {
  return <Skeleton width={w} height={h} radius={round ? 999 : 8} />;
}

/** A list row in waiting: its seat or face, and its two lines. */
function Row({ h, seat = false, face = true, end = false }: { h: number; seat?: boolean; /** False on a player's own rows, which carry no face. */ face?: boolean; /** A figure at the row's end. */ end?: boolean }) {
  return (
    <span className="ch-h-skrow" style={{ minHeight: h }}>
      {face && <Block w={seat ? 30 : 36} h={seat ? 30 : 36} round={!seat} />}
      <span className="ch-h-sklines">
        <Block w="62%" h={14} />
        <Block w="38%" h={11} />
      </span>
      {end && <Block w={36} h={18} />}
    </span>
  );
}

/** The chart in waiting: its three rules and no line. */
function ChartSkel({ h }: { h: number }) {
  return (
    <span className="ch-h-skchart" style={{ height: h }}>
      <i />
      <i />
      <i />
    </span>
  );
}

/** A round in waiting: who and what, its two nines in the scorecard's well, and its figures. */
function RoundSkel({ h, face }: { h: number; face: boolean }) {
  return (
    <span className="ch-h-skround" style={{ height: h }}>
      <span>
        {face && <Block w={40} h={40} round />}
        <span className="ch-h-sklines">
          <Block w="64%" h={14} />
          <Block w="44%" h={11} />
        </span>
        <Block w={44} h={30} />
      </span>
      <i />
      <Block w="40%" h={24} />
    </span>
  );
}

/** Up next in waiting: the green card with its blocks at white 12%, as tall as the loaded card. */
function UpNextSkel({ player }: { player: boolean }) {
  return (
    <div className="ch-h-slot" data-slot="upnext">
      <div className="ch-h-up is-skeleton ch-br-frame" data-tile="upnext">
        <p className="ch-h-up__k">Up next</p>
        {player ? (
          <>
            <span className="ch-h-sk is-kicker" />
            <span className="ch-h-sk is-count" />
            <span className="ch-h-sk is-title" />
            <span className="ch-h-sk is-when" />
          </>
        ) : (
          <>
            <span className="ch-h-sk is-title" />
            <span className="ch-h-sk is-kicker" />
            <span className="ch-h-sk is-when" />
            <span className="ch-h-sk is-count" />
          </>
        )}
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

/**
 * The board in waiting: the same grid and the same cards as the loaded page, a title each, grey blocks for what loads, in the
 * loaded card's own rows and columns, so the cards stand where the loaded ones will (ALL-C29).
 */
function BoardSkel({ phone }: { phone: boolean }) {
  const role = useClubhouseRole();
  const player = role === 'player';
  /** A card whose name depends on who is looking keeps it back until the role is known: a player never sees a coach's titles flash by. */
  const titled = (coachs: string, players: string) => (role == null ? '' : player ? players : coachs);
  return (
    <div className={'ch-h-board' + (phone ? ' is-phone' : '')} data-who={player ? 'player' : 'coach'} aria-hidden="true">
      <UpNextSkel player={player} />
      <HomeTile tile="plan" title="Today’s plan" mode="loading">
        <Block w="100%" h={player ? (phone ? 68 : 46) : phone ? 72 : 46} />
        {!player && <Block w="60%" h={27} />}
        <Block w="100%" h={player ? 143 : phone ? 82 : 118} />
      </HomeTile>
      <HomeTile tile="week" title="This week" mode="loading">
        <div className="ch-h-skwk">
          {Array.from({ length: 7 }, (_, i) => (
            <span key={i}>
              <Block w="60%" h={phone ? 18 : 24} />
              {phone ? (
                <Block w={34} h={34} round />
              ) : (
                <>
                  <Block w="46%" h={11} />
                  <Block w="82%" h={14} />
                  {!player && i % 2 === 1 && (
                    <>
                      <Block w="46%" h={11} />
                      <Block w="70%" h={14} />
                    </>
                  )}
                </>
              )}
            </span>
          ))}
        </div>
        {phone &&
          Array.from({ length: 3 }, (_, i) => (
            <span key={i} className="ch-h-skrow is-plain" style={{ minHeight: WEEK_ROW }}>
              <Block w={72} h={30} />
              <Block w="62%" h={14} />
            </span>
          ))}
      </HomeTile>
      <HomeTile tile="queue" title={titled('Waiting on you', 'From your coach')} mode="loading">
        <Block w={96} h={41} />
        {Array.from({ length: player ? 3 : 5 }, (_, i) => (
          <Row key={i} h={player ? 52 : 48} seat end={!player} />
        ))}
        {player && <Block w={60} h={19} />}
      </HomeTile>
      <HomeTile tile="scoring" title={titled('Team scoring', 'Scoring')} mode="loading">
        {phone && !player && <Block w={220} h={32} />}
        <div className="ch-h-score">
          <div className="ch-h-score__top">
            <Block w={120} h={phone ? 44 : 56} />
            <Block w="70%" h={22} />
          </div>
          <div className="ch-h-score__line">
            <ChartSkel h={phone ? (player ? 190 : 217) : player ? 256 : 276} />
            <Block w={130} h={20} />
          </div>
          <div className={'ch-h-figs' + (player ? ' is-list' : '')}>
            {Array.from({ length: player ? 3 : 4 }, (_, i) => (
              <Block key={i} w={player ? '100%' : 88} h={player ? 41 : 64} />
            ))}
          </div>
          {!player && <Block w="90%" h={38} />}
        </div>
      </HomeTile>
      <HomeTile tile="game" title={titled('The team’s game', 'Your game')} mode="loading">
        <Block w="80%" h={22} />
        {Array.from({ length: 4 }, (_, i) => (
          <Row key={i} h={phone ? (player ? 73 : 139) : player ? 63 : 77} seat end />
        ))}
        <Block w="90%" h={38} />
      </HomeTile>
      {/* Only a coach has a list of players: the card waits until the role is known. */}
      {role != null && !player && (
        <HomeTile tile="players" title="Players" mode="loading">
          {Array.from({ length: 5 }, (_, i) => (
            <Row key={i} h={phone ? 61 : 44} end />
          ))}
        </HomeTile>
      )}
      <HomeTile tile="rounds" title={titled('Recent rounds', 'Your rounds')} mode="loading">
        {phone || player ? (
          <>
            <RoundSkel h={phone ? (player ? 226 : 184) : 193} face={!player} />
            <Row h={56} face={!player} end />
            <Row h={56} face={!player} end />
          </>
        ) : (
          <div className="ch-h-rd__cards">
            {[0, 1, 2].map((i) => (
              <RoundSkel key={i} h={208} face />
            ))}
          </div>
        )}
      </HomeTile>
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
