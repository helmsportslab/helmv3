import type { ChTeammate } from '../../data/roster-player';
import { byLastName } from '../../lib/name-order';

export const SORT_HCP = 'hcp' as const;
export type TeamSort = 'name' | 'class' | typeof SORT_HCP;

/** Ascending, with missing values last. */
const nullsLast = (a: number | null, b: number | null) => (a == null ? (b == null ? 0 : 1) : b == null ? -1 : a - b);

/** Name by surname; class with the seniors first; handicap lowest first. Ties fall back to the name. */
export function sortTeammates(list: ChTeammate[], sort: TeamSort): ChTeammate[] {
  return [...list].sort((a, b) =>
    sort === 'class' ? nullsLast(a.gradYear, b.gradYear) || byLastName(a, b) : sort === SORT_HCP ? nullsLast(a.handicap, b.handicap) || byLastName(a, b) : byLastName(a, b),
  );
}
