/**
 * What a coach in a sequence should get next, and moving them on once they have it. The cron route and the Send button
 * in Sequences both go through here, so the two can't disagree about who shouldn't be emailed.
 */
import { isMassEmail } from './activity-model';
import type { Words } from './compose-email';
import { lacksCompetitor, NO_COMPETITOR, withCompetitor } from './competitor-tag';
import type { TemplateFormat } from '@/app/golf/actions/crm-templates';
import type { Recipient } from './merge-tags';

// The generated types lag behind these tables, and each caller brings its own client.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Client = any;

export interface Enrollment {
  id: string;
  sequence_id: string;
  coach_id: string;
  status: string;
  current_step: number;
  next_send_at: string | null;
  enrolled_at: string;
}
export const ENROLLMENT_COLUMNS = 'id, sequence_id, coach_id, status, current_step, next_send_at, enrolled_at';

export interface Step {
  id: string;
  step_order: number;
  template_id: string | null;
  subject_override: string | null;
  body_override: string | null;
}
export type StepCoach = Omit<Recipient, 'email'> & { id: string; email: string; email_status: string | null; status: string; is_archived: boolean | null; last_contacted_at: string | null };
type StopReason = 'unsubscribed' | 'bounced' | 'manual';

/** The step's own words win over its template's, field by field. Words written in the step are a whole email already. */
export const stepWords = (
  step: Pick<Step, 'subject_override' | 'body_override'>,
  template: { subject: string; body: string; format?: string | null } | null | undefined,
): Words => ({
  subject: step.subject_override?.trim() || template?.subject || '',
  body: step.body_override?.trim() || template?.body || '',
  format: (template?.format as TemplateFormat | null | undefined) ?? 'text',
});

export type NextEmail =
  | { kind: 'stop'; reason: StopReason; why: string }
  | { kind: 'finished' }
  /** `sent`: it already went, and only their place is behind. */
  | { kind: 'send'; coach: StepCoach; step: Step; words: Words; waitHours: number | null; sent: boolean };

/**
 * Takes a due enrollment for five minutes, so two people or two runs can't both send it. False when somebody else has it.
 */
export async function claimEnrollment(client: Client, enrollment: Pick<Enrollment, 'id'>, nowIso: string): Promise<boolean> {
  const { data, error } = await client
    .from('crm_sequence_enrollments')
    .update({ next_send_at: new Date(Date.now() + 5 * 60_000).toISOString() })
    .eq('id', enrollment.id)
    .eq('status', 'active')
    .lte('next_send_at', nowIso)
    .select('id');
  if (error) throw new Error(`Failed to claim enrollment: ${error.message}`);
  return (data?.length ?? 0) > 0;
}

/** Gives a claimed enrollment back when nothing was sent, so trying again finds it due. */
export async function releaseEnrollment(client: Client, enrollment: Pick<Enrollment, 'id' | 'next_send_at'>): Promise<void> {
  const { error } = await client.from('crm_sequence_enrollments').update({ next_send_at: enrollment.next_send_at }).eq('id', enrollment.id).eq('status', 'active');
  if (error) throw new Error(`Failed to give the enrollment back: ${error.message}`);
}

/** Decides what a claimed enrollment gets. Throws when something can't be read: that is not a reason to send. */
export async function nextEmail(client: Client, enrollment: Enrollment): Promise<NextEmail> {
  const stop = (reason: StopReason, why: string): NextEmail => ({ kind: 'stop', reason, why });

  const { data: coach, error: coachError } = await client
    .from('crm_coaches')
    .select('id, name, email, title, school, conference, division, program, team_size, current_software, email_status, status, is_archived, last_contacted_at')
    .eq('id', enrollment.coach_id)
    .single();
  if (coachError || !coach) return stop('manual', 'They’re not in the CRM any more');
  if (coach.is_archived) return stop('manual', 'They’re archived');
  if (coach.status === 'won' || coach.status === 'lost') return stop('manual', coach.status === 'won' ? 'They’re a customer' : 'They were marked lost');

  // An enrollment can sit due for months, and by then someone may be talking to them.
  const { data: contacts, error: contactsError } = await client
    .from('crm_contact_log')
    .select('contact_type, notes, metadata')
    .eq('coach_id', coach.id)
    .gte('contact_date', enrollment.enrolled_at)
    .order('contact_date', { ascending: false })
    .limit(200);
  if (contactsError) throw new Error(`Failed to load the coach's contacts: ${contactsError.message}`);
  const since = contacts as Array<{ contact_type: string; notes: string | null; metadata?: Record<string, unknown> | null }>;
  if (since.some((c) => c.contact_type !== 'note' && !isMassEmail(c))) return stop('manual', 'You’ve been in touch with them since they joined');

  const status = (coach.email_status ?? 'valid').toLowerCase();
  if (status === 'bounced' || status === 'complained') return stop('bounced', status === 'bounced' ? 'Their address bounced' : 'They marked us as spam');
  if (status === 'unsubscribed') return stop('unsubscribed', 'They unsubscribed');
  if (!coach.email) return stop('manual', 'They have no email address');
  const { data: listed, error: listError } = await client.from('crm_email_suppressions').select('id').eq('email', coach.email.trim().toLowerCase()).limit(1);
  // A list that can't be read is not an empty list.
  if (listError) throw new Error(`Failed to check the do-not-email list: ${listError.message}`);
  if ((listed?.length ?? 0) > 0) return stop('unsubscribed', 'They’re on the do-not-email list');

  const order = enrollment.current_step + 1;
  const { data: step, error: stepError } = await client
    .from('crm_sequence_steps')
    .select('id, step_order, template_id, subject_override, body_override')
    .eq('sequence_id', enrollment.sequence_id)
    .eq('step_order', order)
    .maybeSingle();
  if (stepError) throw new Error(`Failed to load step: ${stepError.message}`);
  if (!step) return { kind: 'finished' };

  let template: { subject: string; body: string; format: string | null } | null = null;
  if (step.template_id) {
    const { data, error } = await client.from('crm_email_templates').select('subject, body, format').eq('id', step.template_id).maybeSingle();
    if (error) throw new Error(`Failed to load template: ${error.message}`);
    template = data;
  }
  const words = stepWords(step, template);
  if (!words.subject || !words.body) return stop('manual', `Email ${order} has no words`);

  // Read before the send: a failed read after it looked like the last step, and ended the sequence early.
  const { data: after, error: afterError } = await client
    .from('crm_sequence_steps')
    .select('delay_hours')
    .eq('sequence_id', enrollment.sequence_id)
    .eq('step_order', order + 1)
    .maybeSingle();
  if (afterError) throw new Error(`Failed to load the next step: ${afterError.message}`);

  const sent = since.some((c) => c.metadata?.sequence_enrollment_id === enrollment.id && Number(c.metadata.sequence_step_order) === order);
  const [filled] = sent ? [coach] : await withCompetitor(client, words, [coach]);
  if (!sent && lacksCompetitor(words, filled!)) return stop('manual', NO_COMPETITOR);
  return { kind: 'send', coach: { ...filled, name: coach.name ?? '' }, step, words, waitHours: after ? after.delay_hours : null, sent };
}

async function change(client: Client, id: string, values: Record<string, unknown>) {
  const { error } = await client.from('crm_sequence_enrollments').update(values).eq('id', id);
  if (error) throw new Error(`Their place in the sequence didn’t save: ${error.message}`);
}

export const stopInSequence = (client: Client, id: string, reason: StopReason) =>
  change(client, id, { status: 'stopped', stopped_at: new Date().toISOString(), stop_reason: reason, next_send_at: null });

const FINISHED = () => ({ status: 'completed', completed_at: new Date().toISOString(), stop_reason: 'sequence_completed', next_send_at: null });
export const finishSequence = (client: Client, id: string) => change(client, id, FINISHED());

/** After an email went: on to the wait before the next, or finished. */
export const moveOn = (client: Client, id: string, { step, waitHours }: { step: Pick<Step, 'step_order'>; waitHours: number | null }) =>
  change(client, id, {
    current_step: step.step_order,
    ...(waitHours === null ? FINISHED() : { next_send_at: new Date(Date.now() + waitHours * 3_600_000).toISOString() }),
  });

/** Keeps them in it, and due again later. */
export const waitDays = (client: Client, id: string, days: number) => change(client, id, { next_send_at: new Date(Date.now() + days * 86_400_000).toISOString() });

/** What the contact log says about a sequence's email. The words mark it as one sent to many (activity-model.ts). */
export const sequenceLog = (enrollment: Enrollment, step: Step, subject: string) => ({
  notes: `Sequence step ${step.step_order}: "${subject}"`,
  metadata: {
    sequence_id: enrollment.sequence_id,
    sequence_enrollment_id: enrollment.id,
    sequence_step_id: step.id,
    sequence_step_order: step.step_order,
  },
});
