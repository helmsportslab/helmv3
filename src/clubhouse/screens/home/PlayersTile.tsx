'use client';

import Link from 'next/link';
import type { ChLeaderRow } from '../../data/home';
import { isOut } from '../../data/availability';
import { filterFor, statsHref } from '../../data/stats-filter';
import type { ChYearKey } from '../../lib/class-year';
import { formatFixed } from '../../lib/format';
import { chTrail } from '../../lib/track';
import { rebuiltHref } from '../../shell/nav';
import { Avatar } from '../../ui/Avatar';
import { FormLine, FormRange } from '../../ui/FormLine';
import { AVAILABILITY_WORD } from '../roster/format';
import { teamPlayerHref } from '../stats/links';
import { HomeTile } from './HomeTile';
import { leaderPlaces } from './Leaderboard';
import { TILE_FAILED } from './board-model';
import type { Fail } from './board-fail';
import { QUIET_DAYS } from './model';

/** Rows on the card; the rest are a tap away in Team stats. */
const SHOWN = 5;

/** How long since a player's last scoring round (practice isn't one, as on Roster), and whether it is long enough to look into (an injured or away player's never is). */
export function lastPlayed(p: Pick<ChLeaderRow, 'availability' | 'quietDays'>): { text: string; quiet: boolean } {
  if (p.availability && isOut(p.availability)) return { text: AVAILABILITY_WORD[p.availability], quiet: false };
  const d = p.quietDays;
  if (d == null) return { text: '', quiet: false };
  if (d >= QUIET_DAYS) return { text: `No scoring round in ${d} days`, quiet: true };
  return { text: d <= 0 ? 'Scored today' : d === 1 ? 'Scored yesterday' : `Scored ${d} days ago`, quiet: false };
}

/** The empty card's outline: three places with nobody in them. */
function OutlinePlayers() {
  return (
    <span className="ch-h-pl__outline">
      {[1, 2, 3].map((n) => (
        <span key={n} className="ch-num">
          <b>{n}</b>
          <i />
        </span>
      ))}
    </span>
  );
}

/**
 * Players (coach): the season's scoring order, each with the shape of their last rounds and how long since they posted one. A row opens
 * that player's stats. The lines share one scale, so the same height is the same score in every row.
 */
export function PlayersTile({ rows, years, fail }: { rows: readonly ChLeaderRow[]; years?: Record<string, ChYearKey>; fail: Fail }) {
  const base = { tile: 'players', title: 'Players' } as const;
  if (fail) return <HomeTile {...base} mode="failed" what={TILE_FAILED.players.what} reassure={TILE_FAILED.players.reassure} quiet={fail === 'quiet'} />;
  if (!rows.length) return <HomeTile {...base} mode="empty" visual={<OutlinePlayers />} line="No season averages yet" sentence="Players take their place here once they post an 18-hole round this season." />;
  const places = leaderPlaces([...rows]);
  const shown = rows.slice(0, SHOWN);
  const more = rows.length - shown.length;
  return (
    <HomeTile {...base} data-ctl="CTL-P002-110" meta="Season average" href={rebuiltHref(statsHref('/golf/dashboard/stats', filterFor('season')))} linkLabel="Open every player in Team stats">
      <FormRange trends={shown.map((p) => p.trend)}>
        <ol className="ch-h-pl">
          {shown.map((p, i) => {
            const pos = places[i]!;
            const last = lastPlayed(p);
            const href = rebuiltHref(teamPlayerHref(p.playerId, filterFor('season')));
            const body = (
              <>
                <span className={'ch-h-pl__pos ch-num' + (pos.place === 1 ? ' is-lead' : '')}>{pos.label}</span>
                <Avatar name={p.name} id={p.playerId} size="sm" year={years?.[p.playerId] ?? null} />
                <span className="ch-h-pl__b">
                  <b>{p.name}</b>
                  <span className={'ch-num' + (last.quiet ? ' is-quiet' : '')}>{last.text}</span>
                </span>
                <span className="ch-h-pl__form">
                  <FormLine bare data={p.trend} width={88} height={30} label={p.trend.length > 1 ? `Last ${p.trend.length} rounds: ${p.trend.join(', ')}` : 'Early read'} />
                </span>
                <b className="ch-h-pl__avg ch-num">{formatFixed(p.avg)}</b>
              </>
            );
            return (
              <li key={p.playerId}>
                {href ? (
                  <Link data-ctl="CTL-P002-111" prefetch={false} href={href} className="ch-h-pl__row" onClick={() => chTrail('home open player')}>
                    {body}
                  </Link>
                ) : (
                  <span className="ch-h-pl__row">{body}</span>
                )}
              </li>
            );
          })}
        </ol>
      </FormRange>
      {more > 0 && <p className="ch-h-pl__more ch-num">{`${more} more in Team stats`}</p>}
    </HomeTile>
  );
}
