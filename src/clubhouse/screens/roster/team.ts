import type { ChTeammate } from '../../data/roster-player';
import { byLastName } from '../../lib/name-order';
import { classRank, type RosterClock } from './format';

export const SORT_HCP = 'hcp' as const;
export type TeamSort = 'name' | 'class' | typeof SORT_HCP;

/** Ascending, with missing values last. */
const nullsLast = (a: number | null, b: number | null) => (a == null ? (b == null ? 0 : 1) : b == null ? -1 : a - b);

/** Name by surname; class with the seniors first and past classes near the end (`classRank`); handicap lowest first. Ties fall back to the name. */
export function sortTeammates(list: ChTeammate[], sort: TeamSort, clock?: RosterClock): ChTeammate[] {
  return [...list].sort((a, b) =>
    sort === 'class' ? classRank(a.gradYear, clock) - classRank(b.gradYear, clock) || byLastName(a, b) : sort === SORT_HCP ? nullsLast(a.handicap, b.handicap) || byLastName(a, b) : byLastName(a, b),
  );
}
