'use client';

import Link from 'next/link';
import { useEffect, useRef, type CSSProperties } from 'react';
import type { ChTeamLegs } from '../../data/home';
import type { ChPlayerHome } from '../../data/player-home';
import { filterFor } from '../../data/stats-filter';
import { formatFixed, formatSG } from '../../lib/format';
import { chReturning } from '../../lib/pop-mark';
import { chMotionModeNow } from '../../lib/reduced-motion';
import { chTrail } from '../../lib/track';
import { rebuiltHref } from '../../shell/nav';
import { GolfGlyph } from '../../ui/golf-glyphs';
import { legDetailHref } from '../stats/links';
import { HomeTile } from './HomeTile';
import { Seat } from './Seat';
import { TILE_FAILED } from './board-model';
import type { Fail } from './board-fail';
import { gameIsEmpty, gameLine, playerGame, sgReach, teamGame, type GamePerson, type GameRow } from './game-model';

/** The empty card's outline: the four parts on a bare Tour line. Nothing here is data. */
function OutlineGame() {
  return (
    <span className="ch-h-gm__outline">
      {(['tee', 'target', 'chip', 'putt'] as const).map((g) => (
        <span key={g}>
          <Seat tone="outline">
            <GolfGlyph name={g} size={16} />
          </Seat>
          <i />
        </span>
      ))}
    </span>
  );
}

/** A part's strokes gained as a bar from the Tour line: right of it gained, left of it lost, on the scale every part shares. */
function Bar({ sg, reach }: { sg: number | null; reach: number }) {
  const share = sg == null ? 0 : Math.min(50, (Math.abs(sg) / reach) * 50);
  return (
    <span className="ch-h-gm__track" aria-hidden="true">
      {sg != null && share > 0 && <i className={sg < 0 ? 'is-behind' : 'is-ahead'} style={{ inlineSize: `${share}%` } as CSSProperties} />}
    </span>
  );
}

/** Who gains or loses most in a part: their name, on the way to that part of their game. */
function Who({ p, row }: { p: GamePerson; row: GameRow }) {
  const href = rebuiltHref(legDetailHref(p.id, filterFor(), row.leg), 'coach');
  const body = (
    <>
      <span>{p.words}</span>
      {p.figure && <em className="ch-num">{formatSG(p.value)}</em>}
      <b>
        {p.name}
        {p.more > 0 && <span className="ch-num">{` +${p.more} more`}</span>}
      </b>
    </>
  );
  return href ? (
    <Link data-ctl="CTL-P002-109" prefetch={false} href={href} className="ch-h-gm__who" data-ch-press="" onClick={() => chTrail('home open part of a player')}>
      {body}
    </Link>
  ) : (
    <span className="ch-h-gm__who">{body}</span>
  );
}

/**
 * The bars leave the Tour's line when the card first comes into view, so which side each part falls is seen as it happens. Once:
 * a card on screen when the page opens keeps its bars as they are, and so does everyone with reduced motion.
 */
function useBarsArrive() {
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const el = list.current;
    if (!el || typeof IntersectionObserver === 'undefined' || chMotionModeNow() !== 'full' || chReturning() || el.getBoundingClientRect().top < window.innerHeight) return;
    el.dataset.bars = 'wait';
    const watch = new IntersectionObserver(
      ([seen]) => {
        if (!seen?.isIntersecting) return;
        el.dataset.bars = 'grow';
        watch.disconnect();
      },
      { threshold: 0.3 },
    );
    watch.observe(el);
    return () => {
      watch.disconnect();
      delete el.dataset.bars;
    };
  }, []);
  return list;
}

function Rows({ rows, note }: { rows: GameRow[]; note: string | null }) {
  const reach = sgReach(rows);
  const list = useBarsArrive();
  const measured = rows.some((r) => r.sg != null);
  const people = rows.some((r) => r.gains || r.loses);
  return (
    <>
      {measured && (
        <p className={'ch-h-gm__top' + (people ? ' has-people' : '')} aria-hidden="true">
          <span>Tour</span>
        </p>
      )}
      <ul ref={list} className={'ch-h-gm' + (people ? ' has-people' : '') + (measured ? '' : ' is-unmeasured')}>
        {rows.map((r, i) => (
          <li key={r.key} style={{ '--ch-h-gm-i': i } as CSSProperties}>
            <Seat>
              <GolfGlyph name={r.glyph} size={16} />
            </Seat>
            <span className="ch-h-gm__b">
              <b>{r.label}</b>
              <span className="ch-num">
                <span>{r.stat}</span>
                {r.tour && <span className="ch-h-gm__tour">{r.tour}</span>}
              </span>
            </span>
            {measured && <Bar sg={r.sg} reach={reach} />}
            {measured && (
              <span className={'ch-h-gm__sg ch-num' + (r.sg == null || formatFixed(Math.abs(r.sg)) === '0.0' ? '' : r.sg > 0 ? ' is-ahead' : ' is-behind')}>
                <span className="ch-sr-only">Strokes gained a round: </span>
                {r.sg == null ? <span className="ch-h-gm__none">Not yet</span> : formatSG(r.sg)}
              </span>
            )}
            {people && (
              <span className="ch-h-gm__people">
                {r.gains && <Who p={r.gains} row={r} />}
                {r.loses && <Who p={r.loses} row={r} />}
              </span>
            )}
          </li>
        ))}
      </ul>
      {measured && (
        <p className="ch-h-gm__key">Bars are strokes gained or lost a round against the Tour.</p>
      )}
      {note && <p className="ch-h-gm__note">{note}</p>}
    </>
  );
}

const missing = (stats: boolean, tour: boolean) => [stats && 'Fairways, greens, scrambling and putts didn’t load.', tour && 'Tour marks aren’t available.'].filter(Boolean).join(' ') || null;

/** The team's game (coach): each part against the Tour over every player's last ten, and who gains and loses most in it. */
export function TeamGameTile({ legs, fail }: { legs: ChTeamLegs | null | undefined; fail: Fail }) {
  const base = { tile: 'game', title: 'The team’s game' } as const;
  if (fail) return <HomeTile {...base} mode="failed" what={TILE_FAILED.game.what} reassure={TILE_FAILED.game.reassure} quiet={fail === 'quiet'} visual={<OutlineGame />} />;
  if (gameIsEmpty(legs))
    return <HomeTile {...base} mode="empty" visual={<OutlineGame />} line="No parts to compare yet" sentence="Tee, approach, short game and putting fill in from rounds scored hole by hole." />;
  const rows = teamGame(legs);
  const line = gameLine(rows, 'coach');
  return (
    <HomeTile {...base} data-ctl="CTL-P002-108" meta="Last 10" href={rebuiltHref('/golf/dashboard/stats')} linkLabel="Open the team’s game in Stats">
      {line && <p className="ch-h-gm__line">{line}</p>}
      <Rows rows={rows} note={missing(legs!.cacheError, legs!.tourError)} />
    </HomeTile>
  );
}

/** Your game (player): the same four parts, the player's own figures only. */
export function PlayerGameTile({ legs, fail }: { legs: ChPlayerHome['legs'] | undefined; fail: Fail }) {
  const base = { tile: 'game', title: 'Your game' } as const;
  if (fail) return <HomeTile {...base} mode="failed" what="Your game" reassure={TILE_FAILED.game.reassure} quiet={fail === 'quiet'} visual={<OutlineGame />} />;
  if (gameIsEmpty(legs))
    return <HomeTile {...base} mode="empty" visual={<OutlineGame />} line="No parts to compare yet" sentence="Tee, approach, short game and putting fill in from rounds you score hole by hole." />;
  const rows = playerGame(legs);
  const line = gameLine(rows, 'player');
  return (
    <HomeTile {...base} data-ctl="CTL-P002-115" meta="Last 10" href={rebuiltHref('/golf/dashboard/stats', 'player')} linkLabel="Open your game in Stats">
      {line && <p className="ch-h-gm__line">{line}</p>}
      <Rows rows={rows} note={missing(legs!.cacheError, legs!.benchError)} />
    </HomeTile>
  );
}
