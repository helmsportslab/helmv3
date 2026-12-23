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
const schoolKey = (c: Coach) => c.school.trim().toLowerCase();
const last = (c: Coach) => (c.last_contacted_at ? Date.parse(c.last_contacted_at) : 0);

/**
 * Everyone who fits, and the ones who get it: whoever has waited longest first, so sending again tomorrow reaches the
 * next ones. What we know about an address or a school holds for every record of it: a second record of a customer, of
 * someone who unsubscribed or of someone written to yesterday is still them, and an assistant at a customer's school is
 * a customer. Only a list that is about customers has them.
 */
export function pickGroup(from: readonly Coach[], { division, restDays, mainOnly, most }: GroupQuestions, { customers = false, everybody = from }: { customers?: boolean; everybody?: readonly Coach[] } = {}, now = Date.now()): { fits: Coach[]; gets: Coach[] } {
  const lately = (c: Coach) => restDays > 0 && last(c) >= now - restDays * DAY;
  const addresses = new Set(everybody.filter((c) => c.email && (isSuppressedEmailStatus(c.email_status) || lately(c) || (!customers && c.status === 'won'))).map((c) => c.email!.toLowerCase()));
  const schools = new Set(customers ? [] : everybody.filter((c) => c.status === 'won').map((c) => schoolKey(c)));
  const fits = from
    .filter((c) => c.email && !c.is_archived && !addresses.has(c.email.toLowerCase()) && !schools.has(schoolKey(c))
      && (division === 'all' || c.division === division)
      && (!mainOnly || c.is_primary_contact))
    .sort((a, b) => last(a) - last(b) || a.school.localeCompare(b.school) || a.name.localeCompare(b.name));
  const seen = new Set<string>();
  const once = fits.filter((c) => { const email = c.email!.toLowerCase(); return !seen.has(email) && !!seen.add(email); });
  return { fits: once, gets: once.slice(0, most) };
}
