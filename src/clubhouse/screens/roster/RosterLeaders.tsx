'use client';

import { CircleAlert, TrendingUp, type LucideIcon } from 'lucide-react';
import { CH_SECTION_ICON } from '../../shell/nav';
import type { ChRosterPlayer } from '../../data/roster';
import { Avatar } from '../../ui/Avatar';
import { Icon } from '../../ui/Icon';
import { formatFixed, formatSigned } from '../../lib/format';
import { FormRange } from '../../ui/FormLine';
import { lastFive, leaderPicks, ROSTER_EARLY_FLOOR, yearKeyOf, type RosterClock, type RosterLeader } from './format';
import { nameList } from './useJoinRequests';

/**
 * Each card's name and the window its figure covers, on the card itself (prod audit 2026-11-15, ROSTER-01 and ROSTER-08):
 * the season average over three or more counting rounds, the mean of the last three, and strokes gained a round over the last ten.
 */
// The lowest average is a Stats figure, so it draws the Stats glyph: the trophy is Tournaments' (#2905).
const KIND: Record<RosterLeader['kind'], { label: string; icon: LucideIcon; unit: string }> = {
  low: { label: 'Lowest average', icon: CH_SECTION_ICON.stats, unit: 'season' },
  heater: { label: 'Best last 3', icon: TrendingUp, unit: 'last 3 avg' },
  look: { label: 'Needs a look', icon: CircleAlert, unit: 'SG a round' },
};

/** What a leader's figure is read against: the team's season average, or the player's own. Left out when the two print level. */
export function leaderContext(kind: RosterLeader['kind'], p: Pick<ChRosterPlayer, 'avg'>, value: number, teamAvg: number | null): string | null {
  const against = kind === 'low' ? teamAvg : kind === 'heater' ? p.avg : null;
  if (against == null) return null;
  const by = Number((Number(against.toFixed(1)) - Number(value.toFixed(1))).toFixed(1));
  if (by === 0) return null;
  const words = `${formatFixed(Math.abs(by))} ${by > 0 ? 'under' : 'over'}`;
  return kind === 'low' ? `${words} the team average` : `${words} their season average`;
}

/**
 * The leaders row, coach only (06 7.3): cards in each player's year colour, a sideways snap row on the phone and across the top on
 * desktop. Tapping one opens that player. Absent when nobody qualifies.
 */
export function RosterLeaders({ players, statsError, clock, teamAvg = null, onOpen }: { players: ChRosterPlayer[]; statsError: boolean; clock: RosterClock; /** The team's season average, which the lowest average is read against. */ teamAvg?: number | null; onOpen: (id: string) => void }) {
  const picks = leaderPicks(players, statsError);
  if (picks.length === 0) return null;
  // W24: the cards count only active players with three counting rounds, so a player with a lower average and fewer rounds
  // is not "Lowest average"; the list ranks by the same rule (sort.ts). The row says its rule once, under it.
  // The cards' rounds share the roster's range (CH-03), so the same height is the same score on every card and in the list.
  return (
    <FormRange trends={players.map((p) => lastFive(p.trend))} earlyBelow={3}>
    <div className="ch-rs-ldrs">
      {picks.map(({ kind, player: p, value, tied }) => {
        const k = KIND[kind];
        const year = yearKeyOf(p.gradYear, clock);
        // The figure is always a number with its window; Needs a look says why in words under the name (prod audit
        // 2026-11-15, ROSTER-08: the reason set as a 24px amber "figure" read as a number and was cut at the edge).
        const reason = kind === 'look' && tied.length === 1 ? (p.attention?.text ?? null) : null;
        const figure = kind === 'look' ? formatSigned(value) : formatFixed(value);
        // Players tied on their last three each have their own season average, so a shared card names none.
        const context = reason ?? (kind === 'heater' && tied.length > 1 ? null : leaderContext(kind, p, value, teamAvg));
        return (
          // Named by its face, in the order it is drawn (MAC-09, N13C-19: Voice Control): the label, the figure and its unit,
          // the player; "Open profile" for a screen reader only. No aria-label to disagree with what it shows. A plain card
          // (ROSTER-04): the class year shows on the avatar coin only, not as a tint over the whole card.
          <button data-ctl="CTL-P003-019" key={kind} type="button" className={'ch-rs-ldr' + (tied.length > 1 ? ' is-tied' : '')} data-ch-press-scale=".97" onClick={() => onOpen(p.id)}>
            <span className="ch-rs-ldr__k">
              <span>
                {k.label}
                {/* REC-C39: players level at the figure shown share the card. */}
                {tied.length > 1 && <span className="ch-num"> · T1</span>}
              </span>
              <span className="ch-rs-seat">
                <Icon icon={k.icon} size={15} />
              </span>
            </span>{' '}
            <span className={'ch-rs-ldr__v' + (kind === 'look' ? ' is-loss' : ' ch-num')}>
              {figure}
              <span className="ch-sr-only"> </span>
              {/* Strokes gained reads each player's last ten counted rounds, across the season start, so the card says how many (REC-C20). */}
              <small>{kind === 'look' && p.sgWindow ? `${k.unit}, last ${p.sgWindow.n}` : k.unit}</small>
            </span>{' '}
            <span className="ch-rs-ldr__p">
              <Avatar name={p.name} id={p.id} size="sm" year={year} />
              <b>{tied.length > 3 ? `${tied[0]!.name}, ${tied[1]!.name} and ${tied.length - 2} more` : nameList(tied.map((x) => x.name))}</b>
            </span>
            {context && <span className={'ch-rs-ldr__why' + (reason ? '' : ' is-plain')}>{context}</span>}
            <span className="ch-sr-only">{tied.length > 1 ? `. Open ${p.name}` : '. Open profile'}</span>
            <span className="ch-press-well" aria-hidden="true" />
          </button>
        );
      })}
    </div>
    <p className="ch-rs-ldrs__rule">Leaders count active players with {ROSTER_EARLY_FLOOR}+ counting rounds.</p>
    </FormRange>
  );
}
