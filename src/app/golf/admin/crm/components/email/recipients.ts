import type { Recipient } from '@/lib/crm/merge-tags';
import type { Coach } from '../../crm-config';

export type PrefilledRecipient = { email: string; name?: string | null; coach_id?: string | null };

const OUTSIDE = 'adhoc:';
/** An address with no coach record. Helm can't send to it, because nobody could unsubscribe it. */
export const isOutsider = (coach: Pick<Coach, 'id'>): boolean => coach.id.startsWith(OUTSIDE);

/** Someone who isn't in the CRM, as a coach the send can use. */
function stranger(r: PrefilledRecipient): Coach {
  const now = new Date().toISOString();
  return {
    id: `${OUTSIDE}${r.email.toLowerCase()}`,
    name: r.name || r.email,
    title: null,
    email: r.email,
    phone: null,
    school: '',
    conference: '',
    division: 'D2',
    program: 'mens',
    status: 'contacted',
    priority: 0,
    highlight_color: null,
    is_starred: false,
    notes: null,
    internal_comments: null,
    tags: null,
    team_size: null,
    current_software: null,
    budget_range: null,
    decision_timeline: null,
    pain_points: null,
    best_contact_method: null,
    best_contact_time: null,
    timezone: null,
    last_contacted_at: null,
    next_follow_up_at: null,
    email_status: 'unknown',
    source: null,
    is_archived: false,
    archived_at: null,
    archived_by: null,
    created_at: now,
    updated_at: now,
    athletics_url: null,
    role_level: null,
    is_primary_contact: false,
  };
}

/** Who was picked. An explicit list of addresses is the whole selection: matched to coaches by id, then by address. */
export function pickedCoaches(coaches: readonly Coach[], prefilled: readonly PrefilledRecipient[] | undefined): Coach[] {
  if (!prefilled || prefilled.length === 0) return [...coaches];
  const byId = new Map(coaches.map((c) => [c.id, c]));
  const byEmail = new Map(coaches.flatMap((c) => (c.email ? [[c.email.toLowerCase(), c] as const] : [])));
  const picked = new Map<string, Coach>();
  for (const r of prefilled) {
    const coach = (r.coach_id ? byId.get(r.coach_id) : undefined) ?? byEmail.get(r.email.toLowerCase()) ?? (r.email ? stranger(r) : undefined);
    if (coach) picked.set(coach.id, coach);
  }
  return [...picked.values()];
}

export interface SortedOut {
  to: Coach[];
  noEmail: Coach[];
  /** Unsubscribed, bounced or marked us as spam. */
  blocked: Coach[];
  /** Assistants, when only main contacts are wanted. */
  notMain: Coach[];
  /** A second record of an address that already gets it. */
  twice: Coach[];
}

/** Who gets the email, and why each of the others doesn't. */
export function sortOut(coaches: readonly Coach[], { blocked, mainOnly }: { blocked: (coach: Coach) => boolean; mainOnly: boolean }): SortedOut {
  const out: SortedOut = { to: [], noEmail: [], blocked: [], notMain: [], twice: [] };
  const seen = new Set<string>();
  for (const coach of coaches) {
    if (!coach.email) out.noEmail.push(coach);
    else if (mainOnly && !coach.is_primary_contact) out.notMain.push(coach);
    else if (blocked(coach)) out.blocked.push(coach);
    else if (seen.has(coach.email.toLowerCase())) out.twice.push(coach);
    else {
      seen.add(coach.email.toLowerCase());
      out.to.push(coach);
    }
  }
  return out;
}

/** Their details, as every sender and preview fills them in. */
export function recipientOf(c: Coach): Recipient {
  const { id, name, title, school, conference, division, program, team_size, current_software, competitor } = c;
  return { id, email: c.email ?? '', name, title, school, conference, division, program, team_size, current_software, competitor };
}
