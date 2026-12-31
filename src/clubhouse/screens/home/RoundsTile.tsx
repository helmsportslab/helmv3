'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import type { ChLatestRound, ChNewestDay } from '../../data/home';
import type { ChYearKey } from '../../lib/class-year';
import { chTrail } from '../../lib/track';
import { chipNames } from '../../lib/names';
import { rebuiltHref } from '../../shell/nav';
import { Avatar } from '../../ui/Avatar';
import { HomeTile } from './HomeTile';
import { ScorecardStrip } from './ScorecardStrip';
import { TILE_FAILED, roundsTile, scoreNote } from './board-model';
import type { Fail } from './board-fail';
import { noCardNote } from './latest-round-model';
import { roundHref } from './player-links';
import { TYPE_LABEL } from '../rounds/labels';

type Who = 'coach' | 'player';

/** Practice, Qualifier or Tournament, in Rounds' own words (HOME-C11); nothing for a round with no type. */
const kindWord = (r: ChLatestRound) => (r.kind ? TYPE_LABEL[r.kind] : null);

/** A round link's name: the words drawn on it, in their order (WCAG 2.5.3), then what it opens. */
const recapName = (drawn: Array<string | number | null | undefined>) => `${drawn.filter((w) => w != null && w !== '').join(', ')}. Open recap`;

/** The newest round in full: its player, where and when, the score and to par, then the strip (marks only, two nine totals). */
function Newest({ r, who, years, holesError }: { r: ChLatestRound; who: Who; years?: Record<string, ChYearKey>; holesError: boolean }) {
  const recap = roundHref(r.id, who);
  const said = scoreNote(r);
  const where = [r.meta, kindWord(r)].filter(Boolean).join(' · ');
  const head = (
    <>
      <Avatar name={r.playerName} id={r.playerId} size="md" year={years?.[r.playerId] ?? null} />
      <span className="ch-h-rd__b">
        <b>{r.playerName}</b>
        <span className="ch-num">{where}</span>
      </span>
      <span className={'ch-h-rd__score ch-num' + (r.toPar != null && r.toPar < 0 ? ' is-under' : '')}>
        <b>{r.score}</b>
        <em>{said}</em>
      </span>
    </>
  );
  return (
    <div className="ch-h-rd is-newest" data-ch-share-scope="">
      {recap ? (
        <Link data-ctl="CTL-P002-006" href={recap} className="ch-h-rd__row" onClick={() => chTrail('home open newest round')} aria-label={recapName([r.playerName, where, r.score, said])}>
          {head}
        </Link>
      ) : (
        <div className="ch-h-rd__row">{head}</div>
      )}
      {r.holes ? (
        <ScorecardStrip holes={r.holes} />
      ) : (
        holesError && (
          <p className="ch-h-rd__note" data-ch-code="CH-2203">
            Hole-by-hole scores didn’t load for this round. The total is right.
          </p>
        )
      )}
      {!r.holes && !holesError && r.holesRecorded ? <p className="ch-h-rd__note">{noCardNote(r, recap ? 'Open recap' : null)}</p> : null}
    </div>
  );
}

function Compact({ r, name, who, years }: { r: ChLatestRound; /** The player's short name, told apart from the rest ("Sam M."). */ name: string; who: Who; years?: Record<string, ChYearKey> }) {
  const recap = roundHref(r.id, who);
  const said = scoreNote(r);
  const where = [who === 'coach' ? r.day : r.meta, kindWord(r)].filter(Boolean).join(' · ');
  const body = (
    <>
      <Avatar name={r.playerName} id={r.playerId} size="sm" year={years?.[r.playerId] ?? null} />
      {who === 'coach' ? (
        <span className="ch-h-rd__b">
          <b>{name}</b>
          <span className="ch-num">{where}</span>
        </span>
      ) : (
        <span className="ch-h-rd__name">{where}</span>
      )}
      <b className="ch-h-rd__n ch-num">{r.score}</b>
      <span className="ch-h-rd__par ch-num">{said}</span>
    </>
  );
  return recap ? (
    <Link data-ctl="CTL-P002-098" href={recap} className="ch-h-rd__row is-compact" onClick={() => chTrail('home open round')} aria-label={recapName([who === 'coach' ? name : null, where, r.score, said])}>
      {body}
    </Link>
  ) : (
    <div className="ch-h-rd__row is-compact">{body}</div>
  );
}

/**
 * Recent rounds (coach) / Your rounds (player): the newest round in full, two compact rows under it, and the newest day's
 * count in the title row when it holds more than the rows show. No pager of coins (I-3). A round posted as a total has no strip. With none this season the card is its empty outline:
 * the real strip in its empty mode.
 */
export function RoundsTile({
  who,
  rounds,
  newestDay = null,
  fail,
  holesError = false,
  years,
  action,
  className,
}: {
  who: Who;
  rounds: readonly ChLatestRound[];
  /** Every round of the newest day, so the title row says how many the three rows leave out (HOME-C8). */
  newestDay?: ChNewestDay | null;
  fail: Fail;
  holesError?: boolean;
  years?: Record<string, ChYearKey>;
  /** A coach's one action on the empty card (Invite players), already decided by the board. */
  action?: ReactNode;
  className?: string;
}) {
  const title = who === 'coach' ? 'Recent rounds' : 'Your rounds';
  const base = { tile: 'rounds', title, className } as const;
  if (fail) return <HomeTile {...base} mode="failed" what={who === 'coach' ? TILE_FAILED.rounds.what : 'Your rounds'} reassure={TILE_FAILED.rounds.reassure} quiet={fail === 'quiet'} />;
  const m = roundsTile(rounds, newestDay);
  if (!m.newest)
    return (
      <HomeTile
        {...base}
        mode="empty"
        visual={<ScorecardStrip empty />}
        line="No rounds posted yet this season"
        sentence={who === 'coach' ? 'The newest round appears here as soon as a player posts it, hole by hole when it’s 18.' : 'Your newest round appears here as soon as you post it, hole by hole when it’s 18.'}
        action={action}
      />
    );
  // Where the loader gave no short name, the players on the card are told apart from each other.
  const players = [...new Map(rounds.map((r) => [r.playerId, r.playerName]))];
  const names = new Map(chipNames(players.map(([, full]) => full)).map((short, i) => [players[i]![0], short]));
  return (
    <HomeTile data-ctl="CTL-P002-099" {...base} meta={m.dayTotal ?? undefined} href={rebuiltHref('/golf/dashboard/rounds', who)} linkLabel={who === 'coach' ? 'Open team rounds' : 'Open your rounds'}>
      <Newest r={m.newest} who={who} years={years} holesError={holesError} />
      {m.compact.length > 0 && (
        <div className="ch-h-rd__list">
          {m.compact.map((r) => (
            <Compact key={r.id} r={r} name={r.shortName ?? names.get(r.playerId) ?? r.playerName} who={who} years={years} />
          ))}
        </div>
      )}
    </HomeTile>
  );
}
