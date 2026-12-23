import 'server-only';
import { checkRateLimit } from '@/lib/auth/rate-limit';
import type { createAdminClient } from '@/lib/supabase/admin';
import { classifyEngagement } from './engagement-quality';
import { mergedInto } from './merged-into';

/** One coach pressing again and again says nothing new. */
const OPENS_PER_COACH = { maxAttempts: 6, windowMs: 60 * 60 * 1000 } as const;

/** The links in our emails that carry a coach's id, and where an open is written down. */
const LINKS = {
  booking: { table: 'crm_booking_opens', key: 'crm:book-open', what: 'the booking page' },
  demo: { table: 'crm_demo_opens', key: 'crm:demo-open', what: 'the demo link' },
} as const;

/**
 * For the CRM: this coach opened our link. A mail scanner opens every link within two minutes of the email, and is marked
 * as one. An old link of a merged coach counts for the record that stayed. Nothing is written for a coach we don't have.
 */
export async function recordLinkOpen(
  admin: ReturnType<typeof createAdminClient>,
  link: keyof typeof LINKS,
  coachId: string,
  { source, userAgent, ip, occurredAt }: { source: string; userAgent: string | null; ip: string | null; occurredAt: Date },
): Promise<void> {
  const { table, key, what } = LINKS[link];
  if (!(await checkRateLimit(`${key}:${coachId}`, OPENS_PER_COACH)).allowed) return;
  const [coach, last] = await Promise.all([
    admin.from('crm_coaches').select('id, is_archived').eq('id', coachId).maybeSingle(),
    admin.from('crm_contact_log').select('contact_date').eq('coach_id', coachId).eq('contact_type', 'email').order('contact_date', { ascending: false }).limit(1).maybeSingle(),
  ]);
  const unread = coach.error ?? last.error;
  if (unread) throw new Error(`The coach couldn't be looked up: ${unread.message}`);
  if (!coach.data) return;
  const id = (coach.data.is_archived && (await mergedInto(admin, coachId))) || coachId;
  const { verdict } = classifyEngagement({ occurredAt, referenceAt: last.data?.contact_date ?? null, userAgent, ip });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- crm_demo_opens is in the generated types once its migration is applied
  const { error } = await (admin as any).from(table).insert({ coach_id: id, source, traffic_quality: verdict, opened_at: occurredAt.toISOString() });
  if (error) throw new Error(`Opening ${what} wasn't saved: ${error.message}`);
}
