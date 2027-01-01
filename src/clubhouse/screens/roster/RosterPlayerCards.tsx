'use client';

import type { ReactNode } from 'react';
import { ChevronRight, CircleUserRound, Goal, ListChecks, TrendingUp, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import type { ChRosterHelm, ChRosterPlayer } from '../../data/roster';
import { coachPlayerHref } from '../../data/coachhelm-views-shape';
import { formatToPar } from '../../lib/format';
import { CH_SECTION_ICON, rebuiltHref } from '../../shell/nav';
import { usePressPrefetch } from '../../shell/use-prefetch-tabs';
import { BrassSeat } from '../../ui/Brass';
import { Icon } from '../../ui/Icon';
import { roundDay, strokesApart } from './format';

/** Each card of a player's page, named by one icon on the phone and on the desk's panel. */
export const PROFILE_ICON = {
  season: CH_SECTION_ICON.stats,
  trend: TrendingUp,
  parts: Goal,
  rounds: CH_SECTION_ICON.rounds,
  work: ListChecks,
  about: CircleUserRound,
} satisfies Record<string, LucideIcon>;

/** A card's title beside its brass seat, for the cards that aren't a `Tile`. */
export function SeatTitle({ icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <span className="ch-rs-ttl">
      <BrassSeat icon={icon} size="sm" />
      {children}
    </span>
  );
}

/** "1.7 under the team" for a player's season average; null when either is missing or the two print level. */
export function againstTeam(avg: number | null, teamAvg: number | null): string | null {
  if (avg == null || teamAvg == null) return null;
  const words = strokesApart(avg, teamAvg);
  return words && `${words} the team`;
}

const FAILED = 'Didn\u2019t load';

/**
 * What is open with this player: their focus areas and goals (the Development tab), and on the desk's panel what CoachHelm reads in
 * their rounds (the phone has that as its own card). A count that didn't load says so; it is never a zero.
 */
export function PlayerWork({ p, helm }: { p: ChRosterPlayer; helm?: ChRosterHelm }) {
  const press = usePressPrefetch();
  const dev = rebuiltHref(`/golf/dashboard/stats?player=${p.id}&from=roster&tab=dev`, 'coach');
  const reads = helm?.status === 'on' ? helm.byPlayer[p.id] : undefined;
  const rows: Array<{ label: string; value: string; href: string | null }> = [
    { label: 'Focus areas', value: p.focusAreas == null ? FAILED : p.focusAreas === 0 ? 'None open' : `${p.focusAreas} open`, href: dev },
    { label: 'Goals', value: p.goals == null ? FAILED : p.goals === 0 ? 'None set' : `${p.goals} active`, href: dev },
  ];
  if (helm && helm.status !== 'off') {
    rows.push({
      label: 'CoachHelm',
      value: helm.status === 'failed' ? FAILED : reads ? `${reads.costing} costing, ${reads.working} working` : 'No reads yet',
      href: rebuiltHref(coachPlayerHref('deep-dive', p.id), 'coach'),
    });
  }
  return (
    <ul className="ch-rs-work">
      {rows.map((r) => {
        const inner = (
          <>
            <span>{r.label}</span> <b className={'ch-num' + (r.value === FAILED ? ' is-failed' : '')}>{r.value}</b>
          </>
        );
        return (
          <li key={r.label}>
            {r.href ? (
              <Link data-ctl="CTL-P003-073" href={r.href} {...press(r.href)}>
                {inner}
                <Icon icon={ChevronRight} size={15} />
              </Link>
            ) : (
              <span>{inner}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** The desk panel's last rounds, each opening its round; the phone profile has its own card (RecentRounds). */
export function PeekRounds({ p }: { p: ChRosterPlayer }) {
  return (
    <ul className="ch-rs-rnds">
      {p.recent.map((r) => {
        const href = rebuiltHref(`/golf/dashboard/rounds/${r.id}`, 'coach');
        const inner = (
          <>
            <span className="ch-rs-rnds__b">
              <b>{r.course}</b> <span>{roundDay(r)}</span>
            </span>{' '}
            <span className="ch-rs-rnds__s ch-num">
              <b>{r.score}</b> <span className={r.toPar != null && r.toPar < 0 ? 'is-under' : undefined}>{formatToPar(r.toPar)}</span>
            </span>
          </>
        );
        return (
          <li key={r.id}>
            {href ? (
              <Link data-ctl="CTL-P003-074" href={href}>
                {inner}
              </Link>
            ) : (
              <span>{inner}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
