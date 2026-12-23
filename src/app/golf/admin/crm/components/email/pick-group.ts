/** Who a mass email goes to, worked out from a list and a few questions. Pure, so the rules can be tested without a screen. */
import type { Coach } from '../../crm-config';
import { isSuppressedEmailStatus } from '../../page-contracts';

export interface GroupQuestions {
  division: string;
  /** Leaves out anyone written to in this many days. 0 asks nothing. */
  restDays: number;
  mainOnly: boolean;
  /** At most this many. */
  most: number;
}

const DAY = 86_400_000;
const last = (c: Coach) => (c.last_contacted_at ? Date.parse(c.last_contacted_at) : 0);

/**
 * Everyone who fits, and the ones who get it: whoever has waited longest first, so sending again tomorrow reaches the
 * next ones. A customer never gets a mass email by accident: only a list that is about them has them.
 */
export function pickGroup(coaches: readonly Coach[], { division, restDays, mainOnly, most }: GroupQuestions, { customers = false }: { customers?: boolean } = {}, now = Date.now()): { fits: Coach[]; gets: Coach[] } {
  const fits = coaches
    .filter((c) => c.email && !c.is_archived && !isSuppressedEmailStatus(c.email_status)
      && (customers || c.status !== 'won')
      && (division === 'all' || c.division === division)
      && (!mainOnly || c.is_primary_contact)
      && (restDays === 0 || last(c) < now - restDays * DAY))
    .sort((a, b) => last(a) - last(b) || a.school.localeCompare(b.school) || a.name.localeCompare(b.name));
  // Two records can share one address, and nobody should get the same email twice.
  const seen = new Set<string>();
  const once = fits.filter((c) => { const email = c.email!.toLowerCase(); return !seen.has(email) && !!seen.add(email); });
  return { fits: once, gets: once.slice(0, most) };
}
