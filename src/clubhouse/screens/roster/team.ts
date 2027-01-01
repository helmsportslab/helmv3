import type { ChTeammate } from '../../data/roster-player';
import { byLastName } from '../../lib/name-order';
import { classRank, type RosterClock } from './format';

export const SORT_HCP = 'hcp' as const;
export type TeamSort = 'name' | 'class' | typeof SORT_HCP;

/** Ascending, with missing values last. */
const nullsLast = (a: number | null, b: number | null) => (a == null ? (b == null ? 0 : 1) : b == null ? -1 : a - b);

/** The teammates who graduate with the reader, by last name; none when the reader's own class isn't set. */
export function classmatesOf(players: readonly ChTeammate[]): ChTeammate[] {
  const year = players.find((p) => p.isYou)?.gradYear;
  return year ? players.filter((p) => !p.isYou && p.gradYear === year).sort(byLastName) : [];
}

/** Where the reader's handicap sits among the team's, lowest first. Null without their own, or with fewer than three to place it among. */
export function handicapPlace(players: readonly ChTeammate[]): { mine: number; rank: number; tied: boolean; all: number[] } | null {
  const mine = players.find((p) => p.isYou)?.handicap ?? null;
  const all = players.flatMap((p) => (p.handicap == null ? [] : [p.handicap])).sort((a, b) => a - b);
  if (mine == null || all.length < 3) return null;
  return { mine, rank: all.indexOf(mine) + 1, tied: all.filter((h) => h === mine).length > 1, all };
}

/** Name by surname; class with the seniors first and past classes near the end (`classRank`); handicap lowest first. Ties fall back to the name. */
export function sortTeammates(list: ChTeammate[], sort: TeamSort, clock?: RosterClock): ChTeammate[] {
  return [...list].sort((a, b) =>
    sort === 'class' ? classRank(a.gradYear, clock) - classRank(b.gradYear, clock) || byLastName(a, b) : sort === SORT_HCP ? nullsLast(a.handicap, b.handicap) || byLastName(a, b) : byLastName(a, b),
  );
}
