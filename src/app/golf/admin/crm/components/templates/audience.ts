import { detailsOf, MERGE_TOKENS, type MergeToken } from '@/lib/crm/merge-tags';
import type { Audience } from '@/lib/crm/spam-compliance';
import type { Coach } from '../../crm-config';
import { isSuppressedEmailStatus } from '../../page-contracts';
import { recipientOf } from '../email/recipients';

const conference = (c: Coach) => detailsOf(recipientOf(c)).conference.toLowerCase();

/** The people an email is going to, counted once, so it can say who it would read wrong to. */
export function audienceOf(to: readonly Coach[], everyone: readonly Coach[]): Audience {
  const withCustomers = new Set(everyone.filter((c) => c.status === 'won').map(conference).filter(Boolean));
  const missing: Partial<Record<MergeToken, number>> = {};
  let nearCustomers = 0;
  for (const coach of to) {
    if (withCustomers.has(conference(coach))) nearCustomers += 1;
    const details = detailsOf(recipientOf(coach));
    for (const token of MERGE_TOKENS) if (!details[token]) missing[token] = (missing[token] ?? 0) + 1;
  }
  return { total: to.length, missing, nearCustomers };
}

/** Everyone a template could go to. */
export const outreachAudience = (coaches: readonly Coach[]): Audience =>
  audienceOf(coaches.filter((c) => c.email && c.status !== 'won' && !isSuppressedEmailStatus(c.email_status)), coaches);
