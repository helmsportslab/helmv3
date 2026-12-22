'use server';

/**
 * Sends one email from the team's own Gmail: a first email, a follow-up or an answer. A real mailbox reaches the main
 * inbox more often than Resend does. A batch is the browser calling this once per person with a pause between, so every
 * check here runs for each of them. Off until the service account is set up (gmail-send.ts).
 */

import { revalidatePath } from 'next/cache';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import { createClient } from '@/lib/supabase/server';
import { isEnrollmentWorking, type EnrollmentState } from '@/app/golf/admin/crm/components/enrollment-state';
import { lacksCompetitor, NO_COMPETITOR, withCompetitor } from '@/lib/crm/competitor-tag';
import { composeEmail, isHtmlBody, type Words } from '@/lib/crm/compose-email';
import { followUpStates, type FollowUpState } from '@/lib/crm/follow-ups';
import { isGmailReadConfigured, readSentEmail } from '@/lib/crm/gmail-read';
import { isGmailSendConfigured, sendGmailEmail } from '@/lib/crm/gmail-send';
import { verifyEmailDeliverability } from '@/lib/crm/email-verify';
import { checkDomainAuth, type DomainAuthResult } from '@/lib/crm/domain-auth-check';
import type { Recipient } from '@/lib/crm/merge-tags';
import { hasPostalAddress } from '@/lib/crm/postal-address';
import { buildListUnsubscribeHeaders } from '@/lib/crm/outreach-headers';
import { requireAdmin } from '@/lib/crm/require-crm-admin';
import { claimEnrollment, ENROLLMENT_COLUMNS, finishSequence, moveOn, nextEmail, releaseEnrollment, sequenceLog, stopInSequence, waitDays, type Enrollment } from '@/lib/crm/sequence-step';
import { readCrmSettings } from '@/lib/crm/settings';
import { buildUnsubUrl, canSignUnsubLinks, NO_UNSUB_KEY } from '@/lib/crm/unsubscribe-token';
import { describeError } from '@/lib/utils/describe-error';
import { logServerError, logServerException } from '@/lib/server-error-logger';
import { wallClockInZone } from '@/lib/golf/timezone';

const CRM_REVALIDATE_PATH = '/golf/admin/crm';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnySupabase = any;

/**
 * IANA zone the Gmail direct-send daily cap's day-boundary is anchored to.
 *
 * A single named constant, deliberately: the CRM is single-admin /
 * single-org (unlike the multi-team calendar in
 * src/lib/calendar/availability.ts), so there is no per-team timezone
 * lookup at this call site to fall back on — this stays a constant until
 * the CRM itself becomes team-scoped.
 *
 * `start.setHours(0, 0, 0, 0)` resolved in the RUNTIME's zone, which on
 * Vercel is UTC — so the daily-cap window effectively reset around 8pm
 * Eastern instead of midnight, on a reputation-sensitive cold-outreach
 * mailbox. See countSentToday below.
 */
const CRM_ORG_TIMEZONE = 'America/New_York';

/**
 * A Date carrying today's (y, m, d) AS SEEN in `timeZone`, encoded via the
 * LOCAL Date constructor. Self-consistent within this process regardless of
 * the process's own runtime zone: wallClockInZone reads the same fields
 * back with the same local getters this was built with.
 */
function orgDayAnchor(now: Date, timeZone: string): Date {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
    .format(now)
    .split('-')
    .map(Number);
  const [year, month, day] = parts;
  return new Date(year ?? now.getFullYear(), (month ?? 1) - 1, day ?? 1);
}

/**
 * Start-of-day (00:00:00.000) for "today" in `timeZone`, expressed as the
 * equivalent UTC instant. Delegates the wall-clock -> instant conversion to
 * wallClockInZone (shared with the calendar's availability engine,
 * src/lib/golf/timezone.ts) rather than reimplementing offset math here.
 */
function startOfOrgDayUtc(now: Date, timeZone: string): Date {
  return wallClockInZone(orgDayAnchor(now, timeZone), '00:00', timeZone);
}

/** More than this in a day and Google may start holding the mailbox back. */
const DAILY_CAP = Number(process.env.GMAIL_DAILY_CAP ?? '50');
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;

/** Whether the CRM can send from Gmail itself. If not, it opens Gmail with the email written, which needs no key. */
export async function getGmailSendStatus(): Promise<{ configured: boolean; sentToday?: number; dailyCap?: number }> {
  try {
    await requireAdmin();
  } catch {
    return { configured: false };
  }
  // Every email carries a signed unsubscribe link, so without the key each send would be refused.
  if (!isGmailSendConfigured() || !canSignUnsubLinks()) return { configured: false };
  return { configured: true, sentToday: await countSentToday(await createClient()), dailyCap: DAILY_CAP };
}

/**
 * SPF/DKIM/DMARC self-check for the sending domain (derived from GMAIL_SEND_AS,
 * else HELM_DOMAIN). Admin-gated; returns {checked:false} for non-admins or when
 * no domain is configured. Powers the "email auth" indicator next to direct send.
 */
export async function getDomainAuthStatus(): Promise<{ checked: boolean; result?: DomainAuthResult }> {
  try {
    await requireAdmin();
  } catch {
    return { checked: false };
  }
  const sendAs = process.env.GMAIL_SEND_AS ?? '';
  const domain = sendAs.includes('@') ? sendAs.split('@')[1]! : (process.env.HELM_DOMAIN ?? '');
  if (!domain) return { checked: false };
  try {
    return { checked: true, result: await checkDomainAuth(domain) };
  } catch {
    return { checked: false };
  }
}

// Count of today's Gmail-API sends, for the daily cap.
async function countSentToday(client: AnySupabase): Promise<number> {
  const start = startOfOrgDayUtc(new Date(), CRM_ORG_TIMEZONE);
  const { count, error } = await client
    .from('crm_contact_log')
    .select('id', { count: 'exact', head: true })
    .eq('metadata->>channel', 'gmail_api')
    .gte('contact_date', start.toISOString());
  // Taken as none, a failed count would lift the day's limit.
  if (error) throw new Error(`Today’s emails couldn’t be counted: ${error.message}.`);
  return count ?? 0;
}

// Shared post-send bookkeeping: contact-log row + new_lead -> contacted flip.
//
// CRITICAL: by the time this runs the email has ALREADY been sent, so this must
// NEVER throw — a bookkeeping hiccup must not flip a real send to "failed" (that
// would invite a double-send). Each write is best-effort and logged on failure.
// The status flip is what dedups the batch, so we attempt it even if the
// contact-log insert failed (and vice versa).
async function recordGmailTouch(
  client: AnySupabase,
  userId: string,
  coach: { id: string; status: string | null },
  subject: string,
  sent: { id: string; threadId?: string },
  { templateId, replyId, cold, followUp, sequence }: { templateId?: string | null; replyId?: string | null; cold?: boolean; followUp?: boolean; sequence?: ReturnType<typeof sequenceLog> },
) {
  const nowIso = new Date().toISOString();
  try {
    const { error } = await client.from('crm_contact_log').insert({
      coach_id: coach.id,
      contact_type: 'email',
      subject,
      // "Cold outreach" is how activity-model.ts tells an email to many from a personal answer.
      notes: sequence?.notes ?? (cold ? 'Cold outreach: sent via Gmail' : followUp ? 'Cold outreach: follow-up sent via Gmail' : 'Sent via Gmail (direct)'),
      created_by: userId,
      metadata: {
        channel: 'gmail_api',
        gmail_message_id: sent.id,
        ...(sent.threadId ? { gmail_thread_id: sent.threadId } : {}),
        ...(followUp ? { follow_up: true } : {}),
        // Stamp the template on every send so usage is reconstructable from the
        // log (usage_count alone is a lossy counter that history showed nobody
        // was incrementing on this path).
        // snake_case key — the canonical form the bulk route, the historical
        // backfill, and get_crm_template_performance's join all use.
        ...(templateId ? { template_id: templateId } : {}),
        ...(replyId ? { answers_reply_id: replyId } : {}),
        ...sequence?.metadata,
      },
    });
    if (error) throw error;
  } catch (err) {
    await logServerError(
      `[CRM Gmail] recordGmailTouch: contact-log insert failed: ${describeError(err)}`,
      {
        action: 'recordGmailTouch',
        featureArea: 'crm_gmail',
        extra: { coachId: coach.id },
      },
      'warning',
    );
  }
  try {
    const updates: Record<string, unknown> = { last_contacted_at: nowIso, updated_at: nowIso };
    if (coach.status === 'new_lead') updates.status = 'contacted';
    const { error } = await client.from('crm_coaches').update(updates).eq('id', coach.id);
    if (error) throw error;
  } catch (err) {
    await logServerError(
      `[CRM Gmail] recordGmailTouch: status flip failed: ${describeError(err)}`,
      {
        action: 'recordGmailTouch',
        featureArea: 'crm_gmail',
        extra: { coachId: coach.id },
      },
      'warning',
    );
  }
}

/**
 * Increment a template's usage_count by the number of emails actually sent and
 * stamp last_used_at. Best-effort — a failed bump never fails the send.
 */
async function bumpTemplateUsage(client: AnySupabase, templateId: string, sentCount: number) {
  if (!templateId || sentCount <= 0) return;
  try {
    const { data: tpl } = await client
      .from('crm_email_templates')
      .select('usage_count')
      .eq('id', templateId)
      .maybeSingle();
    const { error } = await client
      .from('crm_email_templates')
      .update({
        usage_count: ((tpl?.usage_count as number | null) ?? 0) + sentCount,
        last_used_at: new Date().toISOString(),
      })
      .eq('id', templateId);
    if (error) throw error;
  } catch (err) {
    await logServerError(
      `[CRM Gmail] bumpTemplateUsage failed: ${describeError(err)}`,
      {
        action: 'bumpTemplateUsage',
        featureArea: 'crm_gmail',
        extra: { templateId, sentCount },
      },
      'warning',
    );
  }
}

async function isSuppressed(client: AnySupabase, email: string): Promise<boolean> {
  // NOTE: crm_email_suppressions is UNIQUE(email, reason) — one address can have
  // MULTIPLE rows (e.g. hard_bounce + complained). .maybeSingle() would ERROR on
  // 2+ rows and report the address as NOT suppressed — the exact opposite of
  // what we want for a multiply-suppressed (most-do-not-contact) address. Use a
  // limited list + presence check instead.
  const { data, error } = await client
    .from('crm_email_suppressions')
    .select('id')
    .eq('email', email.toLowerCase().trim())
    .limit(1);
  // A list that can't be read is not an empty list: nobody is emailed unchecked.
  if (error) throw new Error(`The do-not-email list couldn’t be checked: ${error.message}.`);
  return (data?.length ?? 0) > 0;
}

// Persist a verification failure so a dead address is only ever attempted once
// (the send gate skips any non-'valid' email_status). Best-effort.
async function markUndeliverable(client: AnySupabase, coachId: string) {
  try {
    await client
      .from('crm_coaches')
      .update({ email_status: 'unknown', updated_at: new Date().toISOString() })
      .eq('id', coachId);
  } catch (err) {
    await logServerError(
      `[CRM Gmail] markUndeliverable failed: ${describeError(err)}`,
      {
        action: 'markUndeliverable',
        featureArea: 'crm_gmail',
        extra: { coachId },
      },
      'warning',
    );
  }
}

type SendableCoach = Omit<Recipient, 'email'> & { email: string | null; email_status: string | null; status: string | null; is_archived: boolean | null; last_contacted_at: string | null };
const COACH_COLUMNS = 'id, name, email, email_status, status, is_archived, last_contacted_at, title, school, conference, division, program, team_size, current_software';

const BLOCKED: Record<string, string> = { bounced: 'Their address bounced', complained: 'They marked us as spam', unsubscribed: 'They unsubscribed' };

const THIS_WEEK = 'Contacted in the last 7 days';
async function contactedThisWeek(client: AnySupabase, coach: Pick<SendableCoach, 'id' | 'last_contacted_at'>): Promise<boolean> {
  const weekAgo = Date.now() - WEEK_MS;
  if (coach.last_contacted_at && Date.parse(coach.last_contacted_at) > weekAgo) return true;
  // The log too: the date on the coach is written after an email has gone, and that can fail.
  const { count, error } = await client
    .from('crm_contact_log')
    .select('id', { count: 'exact', head: true })
    .eq('coach_id', coach.id)
    .neq('contact_type', 'note')
    .gte('contact_date', new Date(weekAgo).toISOString());
  if (error) throw new Error(`Their history couldn’t be checked: ${error.message}.`);
  return (count ?? 0) > 0;
}

async function inSequence(client: AnySupabase, coachId: string): Promise<string | null> {
  const { data, error } = await client.from('crm_sequence_enrollments').select('status, next_send_at').eq('coach_id', coachId).eq('status', 'active');
  if (error) throw new Error(`Their sequences couldn’t be checked: ${error.message}.`);
  return (data as EnrollmentState[]).some((e) => isEnrollmentWorking(e)) ? 'A sequence is emailing them' : null;
}

/** Why this coach shouldn't get it, or null. Read again here, whatever the screen showed. Throws when it can't tell. */
async function whyNot(client: AnySupabase, coach: SendableCoach, cold: boolean): Promise<string | null> {
  if (!coach.email) return 'They have no email address';
  if (coach.is_archived) return 'They’re archived';
  if (coach.email_status && coach.email_status !== 'valid') return BLOCKED[coach.email_status] ?? 'Their address failed a check';
  if (await isSuppressed(client, coach.email)) return 'They’re on the do-not-email list';

  if (cold) {
    if (await contactedThisWeek(client, coach)) return THIS_WEEK;

    const busy = await inSequence(client, coach.id);
    if (busy) return busy;
  }

  const verdict = await verifyEmailDeliverability(coach.email);
  if (!verdict.deliverable) {
    await markUndeliverable(client, coach.id);
    return 'Their address can’t receive email';
  }
  return null;
}

/** What Gmail needs to put an answer in the conversation it answers. */
async function threadOf(client: AnySupabase, replyId: string, coach: { id: string; email: string }) {
  const { data, error } = await client.from('crm_replies').select('message_id, thread_id, from_address').eq('id', replyId).eq('coach_id', coach.id).maybeSingle();
  if (error || !data) throw new Error('Their email couldn’t be found, so the answer wasn’t sent.');
  const { message_id: messageId, thread_id: threadId, from_address: from } = data as { message_id: string | null; thread_id: string | null; from_address: string };
  // This sends to the address on their record. Whoever wrote from another one would never see it.
  if (from.trim().toLowerCase() !== coach.email.trim().toLowerCase()) throw new Error('They wrote from another address. Answer them in Gmail.');
  return {
    threadId: threadId ?? undefined,
    // `gmail:` marks a message that came without an id of its own.
    headers: messageId && !messageId.startsWith('gmail:') ? { 'In-Reply-To': messageId, References: messageId } : undefined,
  };
}

/** Puts a follow-up under the email it follows. When that one didn't go from Gmail, or is old, it's an email of its own. */
async function underLastEmail(gmailId: string | null) {
  if (!gmailId || !isGmailReadConfigured()) return undefined;
  const before = await readSentEmail(gmailId).catch(async (err: unknown) => {
    await logServerError(`[CRM Gmail] the email a follow-up goes under couldn't be read: ${describeError(err)}`, { action: 'underLastEmail', featureArea: 'crm_gmail' }, 'warning');
    return null;
  });
  if (!before?.messageIdHeader || !before.subject) return undefined;
  return {
    threadId: before.threadId,
    // Gmail keeps it in the conversation only under the same subject.
    subject: /^re:/i.test(before.subject) ? before.subject : `Re: ${before.subject}`,
    headers: { 'In-Reply-To': before.messageIdHeader, References: before.messageIdHeader },
  };
}

/** The screens say this before a send. It is checked again on the finished email, whatever screen it came from. */
const NO_ADDRESS = 'The law asks for your postal address in a sales email, and this one has none. Add it to the email, or save it in Settings.';
const saysWhere = (text: string, saved: string) => (saved !== '' && text.includes(saved)) || hasPostalAddress(text);

const DAY_IS_FULL = `That’s all ${DAILY_CAP} emails Gmail sends in a day. Send the rest tomorrow.`;
const notSetUp = () => (!isGmailSendConfigured() ? 'Sending from Gmail isn’t set up.' : canSignUnsubLinks() ? null : NO_UNSUB_KEY);

/** `skipped`: this person shouldn't get it. `failed`: something is wrong, so a batch stops there. */
export type GmailResult = { status: 'sent' } | { status: 'skipped' | 'failed'; reason: string };

/** Who of these can get a follow-up now, by id. Asked before a batch is offered, so it holds nobody who'd be refused. */
export async function whoToFollowUp(coachIds: string[]): Promise<Record<string, FollowUpState>> {
  await requireAdmin();
  try {
    const client: AnySupabase = await createClient();
    const states: Record<string, FollowUpState> = {};
    for (const ids of chunkIds([...new Set(coachIds)])) {
      const { data, error } = await client.from('crm_coaches').select('id, email, last_contacted_at').in('id', ids);
      if (error) throw new Error(error.message);
      const coaches = data as Array<{ id: string; email: string | null; last_contacted_at: string | null }>;
      const emails = coaches.flatMap((c) => (c.email ? [c.email.toLowerCase().trim()] : []));
      const down = await client.from('crm_email_suppressions').select('email').in('email', emails);
      if (down.error) throw new Error(down.error.message);
      const listed = new Set((down.data as Array<{ email: string }>).map((d) => d.email));
      const known = await followUpStates(coaches);
      for (const c of coaches) states[c.id] = !c.email || listed.has(c.email.toLowerCase().trim()) ? { skip: 'They’re on the do-not-email list' } : known.get(c.id)!;
    }
    return states;
  } catch (err) {
    await logServerException(err, { action: 'crm_gmail_send.whoToFollowUp', source: 'server_action', sport: 'golf', featureArea: 'crm' });
    throw err;
  }
}

/** Sends one email to one coach, and logs it. Never throws: production hides a thrown message. */
export async function sendCoachViaGmail(input: {
  coachId: string;
  /** A template's words or edited ones. Their details are filled in here, from their record. */
  words: Words;
  templateId?: string | null;
  /** A first email. Not to someone contacted this week, or whom a sequence is emailing. */
  cold?: boolean;
  /** The reply this answers. */
  replyId?: string | null;
  /** To someone who didn't answer the last one. It goes into the same conversation, and a third is refused. */
  followUp?: boolean;
}): Promise<GmailResult> {
  try {
    const { userId } = await requireAdmin();
    const off = notSetUp();
    if (off) return { status: 'failed', reason: off };
    if (!input.words.subject.trim() || !input.words.body.trim()) return { status: 'failed', reason: 'It needs a subject and a message.' };

    const client: AnySupabase = await createClient();
    // The cap is for emails nobody asked for. Someone who wrote gets their answer.
    if (!input.replyId && (await countSentToday(client)) >= DAILY_CAP) return { status: 'failed', reason: DAY_IS_FULL };

    const { data, error } = await client.from('crm_coaches').select(COACH_COLUMNS).eq('id', input.coachId).maybeSingle();
    if (error) throw new Error(`Their record couldn’t be read: ${error.message}.`);
    if (!data) return { status: 'skipped', reason: 'They’re not in the CRM any more' };
    const coach = data as SendableCoach;
    const last = input.followUp ? (await followUpStates([coach])).get(coach.id)! : null;
    if (last && 'skip' in last) return { status: 'skipped', reason: last.skip };
    const reason = await whyNot(client, coach, input.cold ?? false);
    if (reason || !coach.email) return { status: 'skipped', reason: reason ?? 'They have no email address' };

    const [{ postalAddress }, thread, before, [filled]] = await Promise.all([
      readCrmSettings(client),
      input.replyId ? threadOf(client, input.replyId, { id: coach.id, email: coach.email }) : undefined,
      last ? underLastEmail(last.gmailId) : undefined,
      withCompetitor(client, input.words, [coach]),
    ]);
    if (lacksCompetitor(input.words, filled!)) return { status: 'skipped', reason: NO_COMPETITOR };
    const email = composeEmail(input.words, { ...coach, ...filled, email: coach.email }, { unsubscribeUrl: buildUnsubUrl(coach.id), postalAddress });
    if ((input.cold || input.followUp) && !saysWhere(email.text, postalAddress)) return { status: 'failed', reason: NO_ADDRESS };
    const subject = before?.subject ?? email.subject;
    const sent = await sendGmailEmail({
      to: coach.email,
      subject,
      text: email.text,
      // A letter goes as its words alone. Only a template that is HTML goes as HTML.
      ...(email.html !== null && isHtmlBody(input.words) && { html: email.html }),
      // The law asks for a way out of outreach whatever the words say. An answer is part of a conversation.
      extraHeaders: thread ? thread.headers : { ...buildListUnsubscribeHeaders(coach.id), ...before?.headers },
      threadId: thread?.threadId ?? before?.threadId,
    });
    await recordGmailTouch(client, userId, coach, subject, sent, input);
    if (input.templateId) await bumpTemplateUsage(client, input.templateId, 1);
    revalidatePath(CRM_REVALIDATE_PATH);
    return { status: 'sent' };
  } catch (err) {
    await logServerException(err, {
      action: 'crm_gmail_send.sendCoachViaGmail',
      source: 'server_action',
      sport: 'golf',
      featureArea: 'crm',
      metadata: { coachId: input.coachId, templateId: input.templateId, cold: input.cold },
    });
    return { status: 'failed', reason: describeError(err) };
  }
}

/**
 * Sends a coach the email they are due in a sequence, and moves them on to the wait before the next. Somebody who
 * shouldn't get it is taken out of the sequence. Never throws: production hides a thrown message.
 */
export async function sendSequenceEmail(enrollmentId: string): Promise<GmailResult> {
  /** Puts them back in line. Set only while they are claimed and nothing has gone to them. */
  let giveBack: (() => Promise<void>) | null = null;
  try {
    const { userId } = await requireAdmin();
    const off = notSetUp();
    if (off) return { status: 'failed', reason: off };
    const client: AnySupabase = await createClient();
    if ((await countSentToday(client)) >= DAILY_CAP) return { status: 'failed', reason: DAY_IS_FULL };

    const { data, error } = await client.from('crm_sequence_enrollments').select(`${ENROLLMENT_COLUMNS}, crm_sequences(is_active)`).eq('id', enrollmentId).maybeSingle();
    if (error) throw new Error(`Their place in the sequence couldn’t be read: ${error.message}.`);
    const enrollment = data as (Enrollment & { crm_sequences: { is_active: boolean } | null }) | null;
    if (!enrollment) return { status: 'skipped', reason: 'They’re not in the sequence any more' };
    if (!enrollment.crm_sequences?.is_active) return { status: 'failed', reason: 'The sequence is turned off.' };
    if (!(await claimEnrollment(client, enrollment, new Date().toISOString()))) return { status: 'skipped', reason: 'Nothing is due to them any more' };
    giveBack = () => releaseEnrollment(client, enrollment);

    const next = await nextEmail(client, enrollment);
    if (next.kind === 'stop') {
      await stopInSequence(client, enrollment.id, next.reason);
      return { status: 'skipped', reason: `${next.why}, so they’re out of the sequence` };
    }
    if (next.kind === 'finished') {
      await finishSequence(client, enrollment.id);
      return { status: 'skipped', reason: 'They’ve had every email' };
    }
    if (next.sent) {
      await moveOn(client, enrollment.id, next);
      return { status: 'skipped', reason: `They already have email ${next.step.step_order}` };
    }
    const { coach, step, words } = next;
    // The first one is a cold email like any other. Later ones have their own waits between them.
    if (enrollment.current_step === 0 && (await contactedThisWeek(client, coach))) {
      await waitDays(client, enrollment.id, 7);
      return { status: 'skipped', reason: `${THIS_WEEK}, so theirs waits a week` };
    }
    const reason = await whyNot(client, coach, false);
    if (reason) {
      await stopInSequence(client, enrollment.id, 'bounced');
      return { status: 'skipped', reason: `${reason}, so they’re out of the sequence` };
    }

    const { postalAddress } = await readCrmSettings(client);
    const email = composeEmail(words, coach, { unsubscribeUrl: buildUnsubUrl(coach.id), postalAddress });
    if (!saysWhere(email.text, postalAddress)) {
      await giveBack();
      return { status: 'failed', reason: NO_ADDRESS };
    }
    const sent = await sendGmailEmail({
      to: coach.email,
      subject: email.subject,
      text: email.text,
      ...(email.html !== null && isHtmlBody(words) && { html: email.html }),
      extraHeaders: buildListUnsubscribeHeaders(coach.id),
    });
    giveBack = null;
    await recordGmailTouch(client, userId, coach, email.subject, sent, { templateId: step.template_id, sequence: sequenceLog(enrollment, step, email.subject) });
    if (step.template_id) await bumpTemplateUsage(client, step.template_id, 1);
    // Gone already, so a failure here is not a failed email. The log above keeps it from going twice.
    await moveOn(client, enrollment.id, next).catch((err: unknown) => logServerException(err, { action: 'crm_gmail_send.sendSequenceEmail.moveOn', source: 'server_action', sport: 'golf', featureArea: 'crm', metadata: { enrollmentId } }));
    revalidatePath(CRM_REVALIDATE_PATH);
    return { status: 'sent' };
  } catch (err) {
    // If this fails too, the claim runs out in five minutes.
    await giveBack?.().catch(() => {});
    await logServerException(err, { action: 'crm_gmail_send.sendSequenceEmail', source: 'server_action', sport: 'golf', featureArea: 'crm', metadata: { enrollmentId } });
    return { status: 'failed', reason: describeError(err) };
  }
}
