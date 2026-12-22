import 'server-only';
import { isEnrollmentWorking, type EnrollmentState } from '@/app/golf/admin/crm/components/enrollment-state';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import { createAdminClient } from '@/lib/supabase/admin';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import type { Json } from '@/lib/types/database';
import { readContactLogGmailId } from './gmail-read';

/** Two follow-ups and then a rest. Whoever ignored three emails isn't helped by a fourth. */
const MOST_FOLLOW_UPS = 2;
/** A conversation older than this is nobody's open conversation, so the email starts a new one. */
const THREAD_DAYS = 60;
const FOLLOW_UP_AFTER_DAYS = 4;
const DAY_MS = 86_400_000;

/** The email a follow-up goes after. `gmailId` only when it can go under it, in the same conversation. */
export interface LastEmail { gmailId: string | null; subject: string | null }
export type FollowUpState = LastEmail | { skip: string };

type Contact = { coach_id: string | null; contact_type: string; contact_date: string; subject: string | null; metadata: Json | null };
type Answer = { coach_id: string | null; kind: 'booked' | 'request' | 'reply' | 'visit' | 'times' };
type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

const DID: Record<Answer['kind'], string> = {
  booked: 'They have had a meeting or have one coming, so write to them yourself',
  reply: 'They wrote back, so answer them yourself',
  request: 'They asked for a demo, so answer them yourself',
  visit: 'They toured the demo, so write to them yourself',
  times: 'They looked at your times, so write to them yourself',
};

const isFollowUp = ({ metadata }: Contact) => !!metadata && typeof metadata === 'object' && !Array.isArray(metadata) && metadata.follow_up === true;

function stateOf(contacts: readonly Contact[], answers: readonly Answer[], busy: boolean, lastContactedAt: string | null, now: number): FollowUpState {
  const did = (['booked', 'reply', 'request', 'visit', 'times'] as const).find((kind) => answers.some((a) => a.kind === kind));
  if (did) return { skip: DID[did] };
  if (busy) return { skip: 'A sequence is emailing them' };
  const past = contacts.filter((c) => Date.parse(c.contact_date) <= now).sort((a, b) => Date.parse(b.contact_date) - Date.parse(a.contact_date));
  const email = past.find((c) => c.contact_type === 'email');
  if (!email) return { skip: 'They never had an email to follow up on' };
  // The date on the coach too: the log is written after an email has gone, and that can fail.
  const last = Math.max(Date.parse(past[0]!.contact_date), lastContactedAt ? Date.parse(lastContactedAt) : 0);
  if (last > now - FOLLOW_UP_AFTER_DAYS * DAY_MS) return { skip: `Contacted in the last ${FOLLOW_UP_AFTER_DAYS} days` };
  const count = past.filter((c) => isFollowUp(c) && Date.parse(c.contact_date) > now - 2 * THREAD_DAYS * DAY_MS).length;
  if (count >= MOST_FOLLOW_UPS) return { skip: 'They’ve had two follow-ups' };
  const open = Date.parse(email.contact_date) >= now - THREAD_DAYS * DAY_MS;
  return { gmailId: open ? readContactLogGmailId(email.metadata) : null, subject: email.subject };
}

/**
 * Who can get a follow-up now, by coach id, and why the others can't. Throws when it can't tell. Service role, because
 * signed-in users can't read demo visits: call it after requireAdmin.
 */
export async function followUpStates(coaches: ReadonlyArray<{ id: string; last_contacted_at: string | null }>, now = Date.now()): Promise<Map<string, FollowUpState>> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- v_crm_answers names a table the generated types call a view
  const admin = createAdminClient() as any;
  const states = new Map<string, FollowUpState>();
  for (const ids of chunkIds(coaches.map((c) => c.id))) {
    const read = async <T>(what: string, page: (from: number, to: number) => Page<T>): Promise<T[]> => {
      const { data, error } = await fetchAllRowsResult<T>(page);
      if (error) throw new Error(`Their ${what} couldn’t be checked: ${error.message}.`);
      return data ?? [];
    };
    const [contacts, answers, enrolled] = await Promise.all([
      read<Contact>('history', (from, to) => admin.from('crm_contact_log').select('id, coach_id, contact_type, contact_date, subject, metadata').in('coach_id', ids).neq('contact_type', 'note').order('id').range(from, to)),
      read<Answer>('answers', (from, to) => admin.from('v_crm_answers').select('id, coach_id, kind').in('coach_id', ids).order('id').range(from, to)),
      read<EnrollmentState & { coach_id: string }>('sequences', (from, to) => admin.from('crm_sequence_enrollments').select('id, coach_id, status, next_send_at').in('coach_id', ids).eq('status', 'active').order('id').range(from, to)),
    ]);
    for (const coach of coaches.filter((c) => ids.includes(c.id))) {
      const theirs = <T extends { coach_id: string | null }>(rows: readonly T[]) => rows.filter((r) => r.coach_id === coach.id);
      states.set(coach.id, stateOf(theirs(contacts), theirs(answers), theirs(enrolled).some((e) => isEnrollmentWorking(e)), coach.last_contacted_at, now));
    }
  }
  return states;
}
