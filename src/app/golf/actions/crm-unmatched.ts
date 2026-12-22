'use server';

/**
 * Mail that reached the outreach mailbox from an address no CRM coach has.
 * The hourly Gmail job has stored it in `crm_unmatched_inbound` since July
 * 2026, but nothing showed it. The table denies every signed-in user, so these
 * actions check the admin role first and then read with the service role.
 */
import { revalidatePath } from 'next/cache';
import { createAdminClient } from '@/lib/supabase/admin';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import { logServerException } from '@/lib/server-error-logger';
import { getWaiting } from '@/app/golf/actions/crm-activity';
import { stopEmailing } from '@/lib/crm/do-not-email';
import { asksToStop } from '@/lib/crm/opt-out';
import { requireAdmin } from '@/lib/crm/require-crm-admin';
import { addressOf, baseDomain, classifyUnmatched, domainOf, type UnmatchedKind } from '@/lib/crm/unmatched-mail';

export interface SuggestedCoach {
  id: string;
  name: string;
  school: string;
}

export interface UnmatchedMail {
  id: string;
  from: string;
  subject: string | null;
  body: string;
  receivedAt: string;
  kind: UnmatchedKind;
  /** Coaches at the sender's school, customers and main contacts first. */
  suggestions: SuggestedCoach[];
}

export interface UnmatchedFeed {
  mail: UnmatchedMail[];
  /** Everything unreviewed, which can exceed `mail.length`. */
  total: number;
}

export interface InboxCounts {
  /** People with no personal answer yet. */
  waiting: number;
  /** Unreviewed mail from a school or a person; newsletters are left out. */
  other: number;
}

const MAX_ROWS = 500;
const BODY_LIMIT = 4000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Sender domains are untrusted text and go into a PostgREST filter string.
const SAFE_DOMAIN = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;
// Shared mailbox providers say nothing about a school.
const PERSONAL_DOMAINS = new Set(['gmail.com', 'yahoo.com', 'outlook.com', 'hotmail.com', 'icloud.com', 'aol.com', 'me.com']);

function fail(error: unknown, action: string): never {
  void logServerException(error, {
    action: `crm_unmatched.${action}`,
    source: 'server_action',
    sport: 'golf',
    featureArea: 'crm',
  });
  throw error instanceof Error ? error : new Error('The CRM inbox request failed');
}

type Admin = ReturnType<typeof createAdminClient>;
interface CoachRow { id: string; name: string; school: string; email: string | null; status: string; is_primary_contact: boolean | null }

/** Coaches whose address is on one of these senders' domains, by base domain. */
async function coachesByDomain(admin: Admin, senders: string[]): Promise<Map<string, CoachRow[]>> {
  const domains = [...new Set(senders.map((s) => baseDomain(domainOf(s))))]
    .filter((d) => SAFE_DOMAIN.test(d) && !PERSONAL_DOMAINS.has(d));
  const found = new Map<string, CoachRow[]>();
  for (const batch of chunkIds(domains, 40)) {
    const { data, error } = await admin
      .from('crm_coaches')
      .select('id, name, school, email, status, is_primary_contact')
      .or(batch.flatMap((d) => [`email.ilike.%@${d}`, `email.ilike.%.${d}`]).join(','))
      .order('id', { ascending: true })
      .range(0, 499);
    if (error) throw new Error(`Could not look up coaches by school: ${error.message}`);
    for (const row of (data ?? []) as CoachRow[]) {
      const key = baseDomain(domainOf(row.email ?? ''));
      found.set(key, [...(found.get(key) ?? []), row]);
    }
  }
  return found;
}

function kindOf(mail: { from_address: string; subject: string | null }, coaches: ReadonlyMap<string, CoachRow[]>): UnmatchedKind {
  const domain = domainOf(mail.from_address);
  return classifyUnmatched(mail, coaches.has(baseDomain(domain)) ? new Set([domain]) : undefined);
}

function suggest(rows: CoachRow[] | undefined): SuggestedCoach[] {
  const rank = (c: CoachRow) => (c.status === 'won' ? 2 : 0) + (c.is_primary_contact ? 1 : 0);
  return [...(rows ?? [])]
    .sort((a, b) => rank(b) - rank(a) || a.name.localeCompare(b.name))
    .slice(0, 4)
    .map(({ id, name, school }) => ({ id, name, school }));
}

export async function listUnmatchedMail(): Promise<UnmatchedFeed> {
  await requireAdmin();
  try {
    const admin = createAdminClient();
    const { data, error, count } = await admin
      .from('crm_unmatched_inbound')
      .select('id, from_address, subject, body_text, received_at', { count: 'exact' })
      .or('reviewed.is.null,reviewed.eq.false')
      .order('received_at', { ascending: false })
      .range(0, MAX_ROWS - 1);
    if (error) throw new Error(`Could not load unmatched mail: ${error.message}`);

    const rows = data ?? [];
    const coaches = await coachesByDomain(admin, rows.map((r) => r.from_address));
    const mail = rows.map((r): UnmatchedMail => {
      const atSchool = coaches.get(baseDomain(domainOf(r.from_address)));
      return {
        id: r.id,
        from: addressOf(r.from_address),
        subject: r.subject,
        body: (r.body_text ?? '').slice(0, BODY_LIMIT),
        receivedAt: r.received_at,
        kind: kindOf(r, coaches),
        suggestions: suggest(atSchool),
      };
    });
    return { mail, total: count ?? mail.length };
  } catch (error) {
    fail(error, 'listUnmatchedMail');
  }
}

/** Badge numbers for the Inbox: what is waiting for a person. */
export async function getInboxCounts(): Promise<InboxCounts> {
  await requireAdmin();
  try {
    const admin = createAdminClient();
    const [waiting, unmatched] = await Promise.all([
      getWaiting(),
      admin
        .from('crm_unmatched_inbound')
        .select('from_address, subject')
        .or('reviewed.is.null,reviewed.eq.false')
        .order('received_at', { ascending: false })
        .range(0, MAX_ROWS - 1),
    ]);
    if (unmatched.error) throw new Error(`Could not count the inbox: ${unmatched.error.message}`);
    // Sorted with the same coach lookup as the list, so the badge matches it.
    const coaches = await coachesByDomain(admin, unmatched.data.map((m) => m.from_address));
    return {
      waiting: waiting.length,
      other: unmatched.data.filter((m) => kindOf(m, coaches) !== 'bulk').length,
    };
  } catch (error) {
    fail(error, 'getInboxCounts');
  }
}

export async function markUnmatchedReviewed(ids: string[]): Promise<void> {
  await requireAdmin();
  try {
    if (!Array.isArray(ids) || ids.length > MAX_ROWS || !ids.every((id) => UUID.test(id))) {
      throw new Error('Invalid message selection');
    }
    const admin = createAdminClient();
    for (const batch of chunkIds(ids)) {
      const { error } = await admin.from('crm_unmatched_inbound').update({ reviewed: true }).in('id', batch);
      if (error) throw new Error(`Could not mark the mail reviewed: ${error.message}`);
    }
  } catch (error) {
    fail(error, 'markUnmatchedReviewed');
  }
}

/**
 * Files the message as a reply from `coachId`. The reply insert also stops any
 * sequence still running for that coach, as a normal reply does.
 */
export async function linkUnmatchedToCoach(id: string, coachId: string): Promise<{ error: string } | void> {
  await requireAdmin();
  try {
    if (!UUID.test(id) || !UUID.test(coachId)) throw new Error('Invalid message or coach');
    const admin = createAdminClient();
    const { data: mail, error } = await admin
      .from('crm_unmatched_inbound')
      .select('message_id, thread_id, from_address, to_addresses, subject, body_text, body_html, received_at, raw_payload')
      .eq('id', id)
      .or('reviewed.is.null,reviewed.eq.false')
      .single();
    if (error || !mail) throw new Error(`Could not find that message waiting: ${error?.message ?? 'not found'}`);

    const { error: replyError } = await admin
      .from('crm_replies')
      .insert({
        ...mail,
        to_addresses: mail.to_addresses ?? [],
        coach_id: coachId,
        is_read: false,
      });
    if (replyError && replyError.code !== '23505') throw new Error(`Could not file the reply: ${replyError.message}`);
    if (replyError) {
      // Already filed as a reply. Only the mark is left, unless it was filed under someone else.
      const { data: filed, error: filedError } = await admin.from('crm_replies').select('coach_id').eq('message_id', mail.message_id).single();
      if (filedError) throw new Error(`Could not check the existing reply: ${filedError.message}`);
      if (filed.coach_id !== coachId) return { error: 'This message is already filed under another coach.' };
    }

    // They wrote from another address, so the hourly job could only stop that one.
    if (asksToStop({ subject: mail.subject, text: mail.body_text })) {
      const { data: coach, error: coachError } = await admin.from('crm_coaches').select('email').eq('id', coachId).single();
      if (coachError) throw new Error(`Could not read their address: ${coachError.message}`);
      if (coach.email && (await stopEmailing(admin, { email: coach.email, coachId, via: 'reply' })) === 'failed') {
        throw new Error('They ask you to stop emailing them, and that couldn’t be saved. Try again.');
      }
    }

    const { error: markError } = await admin
      .from('crm_unmatched_inbound')
      .update({ reviewed: true, promoted_coach_id: coachId })
      .eq('id', id);
    if (markError) throw new Error(`Filed the reply, but could not clear the message: ${markError.message}`);
    revalidatePath('/golf/admin/crm');
  } catch (error) {
    fail(error, 'linkUnmatchedToCoach');
  }
}
