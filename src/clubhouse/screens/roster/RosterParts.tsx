'use client';

import { useId, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import type { ChRosterPlayer } from '../../data/roster';
import { changeTone, formatSigned } from '../../lib/format';
import { sgScale, sgShare } from '../../lib/sg';
import { sgWindowLine } from '../../lib/sg-window-line';
import { usePressPrefetch } from '../../shell/use-prefetch-tabs';
import { Avatar } from '../../ui/Avatar';
import { GolfGlyph, type GolfGlyphName } from '../../ui/golf-glyphs';
import { Icon } from '../../ui/Icon';
import { NoData } from '../../ui/NoData';
import { nameList, yearKeyOf, type RosterClock } from './format';
import { partHref, partRows, teamParts } from './parts';

/** A part of the game's mark in the shared brass seat. `BrassSeat` takes a lucide icon and these glyphs are ours, so it wears the seat's classes. */
export function PartSeat({ name, best = false }: { name: GolfGlyphName; best?: boolean }) {
  return (
    <span className={`ch-br-seat ch-br-seat--${best ? 'foil' : 'wash'}`} aria-hidden="true">
      <GolfGlyph name={name} size={16} />
    </span>
  );
}

/**
 * Where a player's strokes go: the four parts of the game from one zero (the Tour), on one scale, so the lengths compare. The two ends
 * are named in words and the best sits in the solid brass seat. Each row opens that part on the player's statistics. Nothing is drawn with no
 * figure: the strokes gained figure above already says so.
 */
export function PlayerParts({ p, vs = 'vs Tour' }: { p: ChRosterPlayer; vs?: string }) {
  const press = usePressPrefetch();
  const rows = partRows(p);
  if (!rows) return null;
  const scale = sgScale(rows.map((r) => r.value));
  const over = sgWindowLine(p.sgWindow);
  return (
    <div className="ch-rs-parts" id={`ch-rs-parts-${p.id}`}>
      <ul>
        {rows.map((r) => {
          const href = partHref(p.id, r.section);
          const inner: ReactNode = (
            <>
              <PartSeat name={r.glyph} best={r.best} />
              <span className="ch-rs-parts__b">
                <b>{r.label}</b> {r.word && <span>{r.word}</span>}
              </span>{' '}
              <span className="ch-rs-parts__rail" aria-hidden="true">
                {r.value != null && (
                  <i className={changeTone(r.value, false, 1)} style={{ [r.value >= 0 ? 'left' : 'right']: '50%', width: `${sgShare(r.value, scale) * 50}%` }} />
                )}
              </span>
              <span className={'ch-rs-parts__v ch-num ' + changeTone(r.value, false, 1)}>{r.value == null ? <NoData /> : formatSigned(r.value)}</span>
            </>
          );
          return (
            <li key={r.key}>
              {href ? (
                <Link data-ctl="CTL-P003-071" href={href} className="ch-rs-parts__r" {...press(href)}>
                  {inner}
                </Link>
              ) : (
                <span className="ch-rs-parts__r">{inner}</span>
              )}
            </li>
          );
        })}
      </ul>
      <p className="ch-rs-parts__f ch-num">{`Strokes gained a round ${vs}.`}{over && ` ${over}.`}</p>
    </div>
  );
}

/**
 * The team's best in each part of the game, coach only: who to put beside whoever is losing strokes there. The rail holds every active
 * player's figure on one scale across the four parts, with the Tour's zero as a rule and the leader's dot in brass. Opens the leader.
 */
export function TeamParts({ players, statsError, clock, onOpen, sgBasisUnknown = false }: { players: readonly ChRosterPlayer[]; statsError: boolean; clock: RosterClock; onOpen: (id: string) => void; sgBasisUnknown?: boolean }) {
  const title = useId();
  const parts = teamParts(players, statsError);
  // A failed read already has its own notice.
  if (!parts) return null;
  if (parts.length === 0) {
    // Nothing to compare yet says what fills it.
    if (players.filter((p) => p.status === 'active').length < 2) return null;
    return (
      <section className="ch-rs-best ch-br-rim" aria-labelledby={title}>
        <header>
          <h2 id={title}>Best in each part of the game</h2>
          <p>Fills in once two players have strokes gained and three counting rounds this season.</p>
        </header>
      </section>
    );
  }
  const every = parts.flatMap((x) => x.all);
  const lo = Math.min(0, ...every);
  const hi = Math.max(0, ...every);
  const at = (v: number) => Math.round(((v - lo) / (hi - lo || 1)) * 1000) / 10;
  return (
    <section className="ch-rs-best ch-br-rim" aria-labelledby={title}>
      <header>
        <h2 id={title}>Best in each part of the game</h2>
        <p>Strokes gained a round over each player’s last 10. Each dot is an active player with 3+ counting rounds, and the line is the Tour.{sgBasisUnknown && ' SG basis unknown.'}</p>
      </header>
      <div className="ch-rs-best__g">
        {parts.map((x) => {
          const first = x.leaders[0]!;
          return (
            <button key={x.key} data-ctl="CTL-P003-072" type="button" className="ch-rs-best__c" data-ch-press-scale=".97" onClick={() => onOpen(first.id)}>
              <span className="ch-rs-best__k">
                <PartSeat name={x.glyph} />
                <b>{x.label}</b>
              </span>{' '}
              <span className="ch-rs-best__p">
                <Avatar name={first.name} id={first.id} size="sm" year={yearKeyOf(first.gradYear, clock)} />
                <span>{x.leaders.length > 3 ? `${first.name} and ${x.leaders.length - 1} more` : nameList(x.leaders.map((l) => l.name))}</span>
              </span>{' '}
              <span className={'ch-rs-best__v ch-num ' + changeTone(x.value, false, 1)}>{formatSigned(x.value)}</span>
              <span className="ch-rs-best__rail" aria-hidden="true">
                <u style={{ left: `${at(0)}%` }} />
                {x.all.map((v, i) => (
                  <i key={i} className={i === x.all.length - 1 ? 'ch-br-pt ch-br-pt--key' : undefined} style={{ left: `${at(v)}%` }} />
                ))}
              </span>
              <span className="ch-rs-best__go" aria-hidden="true">
                <Icon icon={ChevronRight} size={15} />
              </span>
              <span className="ch-press-well" aria-hidden="true" />
            </button>
          );
        })}
      </div>
    </section>
  );
}
