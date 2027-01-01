'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import type { ChLatestRound, ChNewestDay } from '../../data/home';
import type { ChYearKey } from '../../lib/class-year';
import { chTrail } from '../../lib/track';
import { chipNames } from '../../lib/names';
import { formatSG } from '../../lib/format';
import { plural } from '../../lib/plural';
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

/** The round's own figures under its card: greens, putts and strokes gained, each only when it was recorded. */
function RoundFigures({ r }: { r: ChLatestRound }) {
  const figs = [
    r.gir != null ? { k: 'Greens', v: r.gir.replace('/', ' of ') } : null,
    r.putts != null ? { k: 'Putts', v: String(r.putts) } : null,
    r.sg != null ? { k: 'Strokes gained', v: formatSG(r.sg) } : null,
  ].filter((f): f is { k: string; v: string } => !!f);
  if (!figs.length) return null;
  return (
    <dl className="ch-h-rd__figs">
      {figs.map((f) => (
        <div key={f.k}>
          <dt>{f.k}</dt>
          <dd className="ch-num">{f.v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** "13 of 18 greens, 27 putts": an older round's figures in one line; null with neither. */
const figureLine = (r: ChLatestRound) => [r.gir != null ? `${r.gir.replace('/', ' of ')} greens` : null, r.putts != null ? plural(r.putts, 'putt') : null].filter(Boolean).join(', ') || null;

/** A round in full: its player, where and when, the score and to par, then the strip (marks only, two nine totals). */
function FullRound({ r, who, years, holesError }: { r: ChLatestRound; who: Who; years?: Record<string, ChYearKey>; holesError: boolean }) {
  const recap = roundHref(r.id, who);
  const said = scoreNote(r);
  const where = [r.meta, kindWord(r)].filter(Boolean).join(' · ');
  // The course on its own line, then the day and the rest, so a narrow card never strands a dot at a line's end.
  const [course, ...rest] = where.split(' · ');
  const head = (
    <>
      {/* Every round on a player's card is their own: the course leads, with no name or face to say so. */}
      {who === 'coach' && <Avatar name={r.playerName} id={r.playerId} size="md" year={years?.[r.playerId] ?? null} />}
      <span className="ch-h-rd__b">
        <b>{who === 'coach' ? r.playerName : course}</b>
        {who === 'coach' && <span>{course}</span>}
        {rest.length > 0 && <span className="ch-h-rd__when ch-num">{rest.join(' · ')}</span>}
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
        <Link data-ctl="CTL-P002-006" href={recap} className="ch-h-rd__row" data-ch-press="" onClick={() => chTrail('home open newest round')} aria-label={recapName([who === 'coach' ? r.playerName : null, where, r.score, said])}>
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
      {!r.holes && !holesError && !r.holesRecorded ? <p className="ch-h-rd__note">Posted as a total, without its holes.</p> : null}
      <RoundFigures r={r} />
    </div>
  );
}

function Compact({ r, name, who, years }: { r: ChLatestRound; /** The player's short name, told apart from the rest ("Sam M."). */ name: string; who: Who; years?: Record<string, ChYearKey> }) {
  const recap = roundHref(r.id, who);
  const said = scoreNote(r);
  const where = [who === 'coach' ? r.day : r.meta, kindWord(r)].filter(Boolean).join(' · ');
  const line = figureLine(r);
  const [course, ...rest] = where.split(' · ');
  const body = (
    <>
      {who === 'coach' && <Avatar name={r.playerName} id={r.playerId} size="sm" year={years?.[r.playerId] ?? null} />}
      <span className="ch-h-rd__b">
        <b>{who === 'coach' ? name : course}</b>
        {who === 'coach' ? where && <span className="ch-num">{where}</span> : rest.length > 0 && <span className="ch-h-rd__when ch-num">{rest.join(' · ')}</span>}
        {line && <span className="ch-h-rd__when ch-num">{line}</span>}
      </span>
      <b className="ch-h-rd__n ch-num">{r.score}</b>
      <span className="ch-h-rd__par ch-num">{said}</span>
    </>
  );
  return recap ? (
    <Link data-ctl="CTL-P002-098" href={recap} className="ch-h-rd__row is-compact" data-ch-press="" onClick={() => chTrail('home open round')} aria-label={recapName([who === 'coach' ? name : null, where, line, r.score, said])}>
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
  wide = false,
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
  /** The coach's desk: the three rounds stand side by side, each with its own card. */
  wide?: boolean;
}) {
  const title = who === 'coach' ? 'Recent rounds' : 'Your rounds';
  const base = { tile: 'rounds', title, className } as const;
  if (fail) return <HomeTile {...base} mode="failed" what={who === 'coach' ? TILE_FAILED.rounds.what : 'Your rounds'} reassure={TILE_FAILED.rounds.reassure} quiet={fail === 'quiet'} visual={<ScorecardStrip empty />} />;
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
      {wide ? (
        <div className="ch-h-rd__cards">
          {[m.newest, ...m.compact].map((r) => (
            <FullRound key={r.id} r={r} who={who} years={years} holesError={holesError} />
          ))}
        </div>
      ) : (
        <FullRound r={m.newest} who={who} years={years} holesError={holesError} />
      )}
      {!wide && m.compact.length > 0 && (
        <div className="ch-h-rd__list">
          {m.compact.map((r) => (
            <Compact key={r.id} r={r} name={r.shortName ?? names.get(r.playerId) ?? r.playerName} who={who} years={years} />
          ))}
        </div>
      )}
    </HomeTile>
  );
}
